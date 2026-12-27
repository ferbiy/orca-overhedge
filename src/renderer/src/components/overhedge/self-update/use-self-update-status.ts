// Overhedge: one host's fork update status, shared by everything that shows it. Reads with `if-due`
// (the host asks GitHub at most every few hours), re-reads every half hour, and every second while a
// download or restart runs.
import { useCallback, useState, useSyncExternalStore } from 'react'
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { readSelfUpdateStatus } from './self-update-client'

const IDLE_POLL_MS = 30 * 60_000
const BUSY_POLL_MS = 1_000

export function selfUpdateBusy(status: OverhedgeSelfUpdateStatus | null): boolean {
  const state = status?.install.state
  return state === 'downloading' || state === 'verifying' || state === 'restarting'
}

export class SelfUpdateStatusFeed {
  private status: OverhedgeSelfUpdateStatus | null = null
  private readonly listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  /** A newer read or `set` wins over a slower, older read. */
  private turn = 0
  private readingTurn = -1

  constructor(private readonly target: RuntimeClientTarget) {}

  read = (): OverhedgeSelfUpdateStatus | null => this.status

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    // Opening Settings or the badge shows the host's present status, not the last half hour's.
    if (this.readingTurn !== this.turn) {
      this.poll()
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) {
        this.turn += 1
        clearTimeout(this.timer)
      }
    }
  }

  set = (status: OverhedgeSelfUpdateStatus | null): void => {
    this.turn += 1
    this.status = status
    this.schedule()
    for (const listener of this.listeners) {
      listener()
    }
  }

  async checkNow(): Promise<void> {
    this.set(await readSelfUpdateStatus(this.target, 'now'))
  }

  private poll(): void {
    this.turn += 1
    const turn = this.turn
    this.readingTurn = turn
    this.schedule()
    readSelfUpdateStatus(this.target, selfUpdateBusy(this.status) ? undefined : 'if-due')
      .then((next) => {
        if (turn === this.turn) {
          this.set(next)
        }
      })
      .catch(() => {
        if (turn === this.turn) {
          this.turn += 1
        }
      })
  }

  private schedule(): void {
    clearTimeout(this.timer)
    if (this.listeners.size > 0) {
      this.timer = setTimeout(
        () => this.poll(),
        selfUpdateBusy(this.status) ? BUSY_POLL_MS : IDLE_POLL_MS
      )
    }
  }
}

const feeds = new Map<string, SelfUpdateStatusFeed>()

export function selfUpdateStatusFeed(
  target: RuntimeClientTarget,
  targetKey: string
): SelfUpdateStatusFeed {
  let feed = feeds.get(targetKey)
  if (!feed) {
    feed = new SelfUpdateStatusFeed(target)
    feeds.set(targetKey, feed)
  }
  return feed
}

export function useSelfUpdateStatus(
  target: RuntimeClientTarget,
  targetKey: string
): {
  status: OverhedgeSelfUpdateStatus | null
  setStatus: (status: OverhedgeSelfUpdateStatus | null) => void
  checkNow: () => Promise<void>
  checkingNow: boolean
} {
  const feed = selfUpdateStatusFeed(target, targetKey)
  const status = useSyncExternalStore(feed.subscribe, feed.read)
  const [checkingNow, setCheckingNow] = useState(false)
  const checkNow = useCallback(() => {
    setCheckingNow(true)
    return feed.checkNow().finally(() => setCheckingNow(false))
  }, [feed])
  return { status, setStatus: feed.set, checkNow, checkingNow }
}
