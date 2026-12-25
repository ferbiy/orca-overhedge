// Overhedge: with "Follow new messages" off, a chat follows only from the reader's own message until
// that message reaches the top, then holds still, so a reader who walked away finds it there.
import type { ScrollGeometry } from '../../native-chat/viewport/scroll/native-chat-autoscroll'

export type ChatReadingHoldRows = {
  /** Loaded and current; until then the view settles at the end as usual. */
  ready: boolean
  /** Changes with the rows, not with their measurement. */
  revision: unknown
  /** The reader's newest own message, or null. */
  sentKey: string | null
  /** The offset that brings that message to the top. */
  sentTop: () => number | null
  alignSent: () => void
}

/** What a growing transcript does to a view at the end. */
export type ChatReadingHoldStep = 'follow' | 'stop' | 'align'

export class ChatReadingHold {
  private rows: ChatReadingHoldRows | undefined
  private settled = false
  private seenRevision: unknown
  private handledKey: string | null = null
  /** Sent, but the message has no row yet. */
  private awaitingSent = false

  update(rows: ChatReadingHoldRows | undefined): void {
    this.rows = rows
  }

  open(): void {
    this.settled = false
  }

  /** The chat finished opening, or the reader went to the end: what is there now has been read. */
  settle(): void {
    this.settled = this.rows?.ready === true
    this.seenRevision = this.rows?.revision
    this.handledKey = this.rows?.sentKey ?? null
    this.awaitingSent = false
  }

  /** A send, or Jump to latest, put the view at the end. */
  atEnd(reason?: 'send'): void {
    if (reason === 'send') {
      this.awaitingSent = true
    } else {
      this.settle()
    }
  }

  align(): void {
    this.rows?.alignSent()
  }

  step({ scrollHeight, clientHeight }: ScrollGeometry, revealed: boolean): ChatReadingHoldStep {
    const rows = this.rows
    if (!rows?.ready || !this.settled) {
      return 'follow'
    }
    if (rows.sentKey !== null && rows.sentKey !== this.handledKey) {
      const top = rows.sentTop()
      if (top === null || top > scrollHeight - clientHeight) {
        return 'follow'
      }
      this.settle()
      return 'align'
    }
    if (this.awaitingSent || revealed || rows.revision === this.seenRevision) {
      this.seenRevision = rows.revision
      return 'follow'
    }
    return 'stop'
  }
}
