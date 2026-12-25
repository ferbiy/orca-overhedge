import { subscribeRuntimeRpc } from '@/runtime/rpc/subscriptions/runtime-rpc-subscribe'
import { getRuntimeEnvironmentRevision } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import { getRuntimeEnvironmentConnectionGeneration } from '@/store/slices/runtime-status/runtime-status-connection-generation'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  MESSAGE_BOOKMARK_METHODS_BY_ACTION as METHOD,
  MessageBookmarkSnapshotSchema,
  type MessageBookmark,
  type MessageBookmarkChat
} from '../../../../shared/message-bookmarks/message-bookmark-contract'

const RETRY_MS = 5_000
/** A host that answers this way has no bookmarks to offer until it reconnects, perhaps updated. */
const UNSUPPORTED_CODES = new Set(['method_not_found', 'forbidden', 'unsupported_method'])

export type MessageBookmarkFeedState = {
  /** `offline` keeps the last list the host sent. */
  status: 'loading' | 'ready' | 'offline' | 'unsupported'
  bookmarks: readonly MessageBookmark[]
  /** Null while the host has not said which chats exist. */
  chats: ReadonlyMap<string, MessageBookmarkChat> | null
  /** Ids of bookmarks whose message is gone, as of the last check. */
  missing: ReadonlySet<string>
  /** The host's file is from a newer Orca, so it can't be read there. */
  newerVersion: boolean
}

const INITIAL: MessageBookmarkFeedState = {
  status: 'loading',
  bookmarks: [],
  chats: null,
  missing: new Set(),
  newerVersion: false
}

function chatsById(
  chats: readonly MessageBookmarkChat[] | undefined
): MessageBookmarkFeedState['chats'] {
  return chats ? new Map(chats.map((chat) => [chat.sessionId, chat])) : null
}

function errorCode(error: unknown): unknown {
  return error && typeof error === 'object' && 'code' in error ? error.code : null
}

/** One host's bookmarks, on one shared stream while anything shows them. */
export class MessageBookmarkFeed {
  private state = INITIAL
  private readonly listeners = new Set<() => void>()
  private release: (() => void) | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  private retryAt = 0
  /** The connection that refused; the same one would refuse again. */
  private refusedBy: string | null = null
  private generation = 0
  private frames = 0
  private active = false

  constructor(readonly target: RuntimeClientTarget) {}

  read = (): MessageBookmarkFeedState => this.state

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

  /** Asks the host which bookmarked messages and chats are gone. */
  async check(sessionId?: string): Promise<void> {
    const frames = this.frames
    const answer = MessageBookmarkSnapshotSchema.parse(
      await callRuntimeRpc(this.target, METHOD.list, {
        checkMessages: true,
        ...(sessionId === undefined ? {} : { sessionId })
      })
    )
    const checked = new Set(answer.bookmarks.map((bookmark) => bookmark.id))
    const missing = [...this.state.missing].filter((id) => !checked.has(id))
    this.publish({
      missing: new Set([...missing, ...(answer.missing ?? [])]),
      // A frame that arrived meanwhile knows the chats better than this answer.
      ...(sessionId === undefined && answer.chats && frames === this.frames
        ? { chats: chatsById(answer.chats) }
        : {})
    })
  }

  async add(sessionId: string, itemId: string): Promise<MessageBookmark> {
    const { bookmark } = await callRuntimeRpc<{ bookmark: MessageBookmark }>(
      this.target,
      METHOD.add,
      { sessionId, itemId }
    )
    this.put(bookmark)
    return bookmark
  }

  async rename(id: string, label: string): Promise<void> {
    const { bookmark } = await callRuntimeRpc<{ bookmark: MessageBookmark }>(
      this.target,
      METHOD.rename,
      { id, label }
    )
    this.put(bookmark)
  }

  async remove(id: string): Promise<void> {
    await callRuntimeRpc(this.target, METHOD.remove, { id })
    this.publish({ bookmarks: this.state.bookmarks.filter((entry) => entry.id !== id) })
  }

  private put(bookmark: MessageBookmark): void {
    const { bookmarks } = this.state
    this.publish({
      bookmarks: bookmarks.some((entry) => entry.id === bookmark.id)
        ? bookmarks.map((entry) => (entry.id === bookmark.id ? bookmark : entry))
        : [...bookmarks, bookmark]
    })
  }

  private publish(change: Partial<MessageBookmarkFeedState>): void {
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
    if (this.active || this.listeners.size === 0) {
      return
    }
    const connection = this.connection()
    if (this.refusedBy === connection) {
      return
    }
    // Every message row that mounts lands here, so only the timer may end the wait.
    const wait = this.retryAt - performance.now()
    if (wait > 0) {
      this.retry ??= setTimeout(() => {
        this.retry = undefined
        this.open()
      }, wait)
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
      const unsupported = UNSUPPORTED_CODES.has(String(errorCode(error)))
      this.refusedBy = unsupported ? connection : null
      this.retryAt = unsupported ? 0 : performance.now() + RETRY_MS
      this.publish({ status: unsupported ? 'unsupported' : 'offline' })
      this.open()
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
          const frame = MessageBookmarkSnapshotSchema.safeParse(value)
          if (!frame.success) {
            // The stream's end frame, or a host that speaks another shape.
            lose()
            return
          }
          this.frames += 1
          this.publish({
            status: 'ready',
            bookmarks: frame.data.bookmarks,
            chats: chatsById(frame.data.chats),
            newerVersion: frame.data.problem === 'newer_version'
          })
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

const feeds = new Map<string, MessageBookmarkFeed>()

export function messageBookmarkFeed(target: RuntimeClientTarget): MessageBookmarkFeed {
  const key = target.kind === 'local' ? 'local' : `environment:${target.environmentId}`
  let feed = feeds.get(key)
  if (!feed) {
    feed = new MessageBookmarkFeed(target)
    feeds.set(key, feed)
  }
  return feed
}
