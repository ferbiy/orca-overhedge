import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeEnvironmentRevision } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import { subscribeRuntimeRpc } from '@/runtime/rpc/subscriptions/runtime-rpc-subscribe'
import { getRuntimeEnvironmentConnectionGeneration } from '@/store/slices/runtime-status/runtime-status-connection-generation'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  UPDATE_NOTICE_METHOD as METHOD,
  UpdateNoticeSnapshotSchema,
  type UpdateNoticeStartResult,
  type UpdateNoticeTool
} from '../../../../shared/update-notices/update-notice-contract'

const RETRY_MS = 5_000
/** Starting waits for a shell on a host that may be busy. */
const START_TIMEOUT_MS = 60_000
const UNSUPPORTED_CODES = new Set(['method_not_found', 'forbidden', 'unsupported_method'])

export type UpdateNoticeFeedState = {
  /** `offline` keeps what the host last sent. */
  status: 'loading' | 'ready' | 'offline' | 'unsupported'
  tools: readonly UpdateNoticeTool[]
}

function errorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
}

/** One host's update notices, on one shared stream while anything shows them. */
export class UpdateNoticeFeed {
  private state: UpdateNoticeFeedState = { status: 'loading', tools: [] }
  private readonly listeners = new Set<() => void>()
  private release: (() => void) | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  /** The connection that refused; the same one would refuse again. */
  private refusedBy: string | null = null
  private generation = 0
  private active = false
  private connected: boolean

  constructor(readonly target: RuntimeClientTarget) {
    this.connected = target.kind === 'local'
  }

  read = (): UpdateNoticeFeedState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    this.open()
    return () => {
      this.listeners.delete(listener)
      // A remount in the same commit keeps the stream.
      queueMicrotask(() => {
        if (this.listeners.size === 0) {
          this.end()
        }
      })
    }
  }

  /** Opened only on a live connection: a badge must not dial or wake a host. */
  setConnected(connected: boolean): void {
    if (this.connected === connected) {
      return
    }
    this.connected = connected
    if (connected) {
      this.open()
    } else {
      this.end()
      this.publish({ status: 'offline' })
    }
  }

  /** `seen` is what the person read, which may be older than the last frame. */
  start(
    seen: Pick<UpdateNoticeTool, 'id' | 'available' | 'command'>
  ): Promise<UpdateNoticeStartResult> {
    return callRuntimeRpc<UpdateNoticeStartResult>(
      this.target,
      METHOD.start,
      { id: seen.id, available: seen.available, command: seen.command ?? [] },
      { timeoutMs: START_TIMEOUT_MS }
    )
  }

  /** False when the command no longer takes this answer. */
  async choose(id: string, runId: string, input: string): Promise<boolean> {
    const result = await callRuntimeRpc<{ sent: boolean }>(this.target, METHOD.choose, {
      id,
      runId,
      input
    })
    return result.sent
  }

  async dismissRun(id: string, runId: string): Promise<void> {
    await callRuntimeRpc(this.target, METHOD.dismissRun, { id, runId })
  }

  private publish(change: Partial<UpdateNoticeFeedState>): void {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) {
      listener()
    }
  }

  private end(): void {
    this.generation += 1
    this.active = false
    clearTimeout(this.retry)
    this.retry = undefined
    this.release?.()
    this.release = undefined
  }

  private connection(): string {
    const { target } = this
    return target.kind === 'local'
      ? 'local'
      : `${getRuntimeEnvironmentRevision(target.environmentId)}:${getRuntimeEnvironmentConnectionGeneration(target.environmentId)}`
  }

  private open(): void {
    if (this.active || this.retry || !this.connected || this.listeners.size === 0) {
      return
    }
    const connection = this.connection()
    if (this.refusedBy === connection) {
      return
    }
    this.active = true
    this.generation += 1
    const generation = this.generation
    const lose = (error?: unknown): void => {
      if (generation !== this.generation) {
        return
      }
      this.end()
      if (UNSUPPORTED_CODES.has(errorCode(error))) {
        this.refusedBy = connection
        this.publish({ status: 'unsupported', tools: [] })
        return
      }
      this.publish({ status: 'offline' })
      this.retry = setTimeout(() => {
        this.retry = undefined
        this.open()
      }, RETRY_MS)
    }
    void subscribeRuntimeRpc(
      this.target,
      METHOD.subscribe,
      {},
      {
        onEvent: (value) => {
          if (generation !== this.generation) {
            return
          }
          const frame = UpdateNoticeSnapshotSchema.safeParse(value)
          if (frame.success) {
            this.publish({ status: 'ready', tools: frame.data.tools })
          } else {
            // The stream's end frame, or a host that speaks another shape.
            lose()
          }
        },
        onError: lose,
        onClose: () => lose()
      }
    ).then((handle) => {
      if (generation === this.generation) {
        this.release = handle.unsubscribe
      } else {
        handle.unsubscribe()
      }
    }, lose)
  }
}

const feeds = new Map<string, UpdateNoticeFeed>()

export function updateNoticeFeed(key: string, target: RuntimeClientTarget): UpdateNoticeFeed {
  let feed = feeds.get(key)
  if (!feed) {
    feed = new UpdateNoticeFeed(target)
    feeds.set(key, feed)
  }
  return feed
}
