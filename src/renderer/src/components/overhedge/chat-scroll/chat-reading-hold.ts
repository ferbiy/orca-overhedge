// Overhedge: with "Follow new messages" off, a chat follows only from the reader's own message until
// that message reaches the top, then holds still, so a reader who walked away finds it there. A chat
// they come back to stands where they left it.
import type { ScrollGeometry } from '../../native-chat/viewport/scroll/native-chat-autoscroll'

export type ChatReadingHoldRows = {
  /** Loaded and current; until then an opening chat rests at the end as usual. */
  ready: boolean
  /** Changes with the rows, not with their measurement. */
  revision: unknown
  /** The reader's newest own message. */
  sentKey: string | null
  /** The offset that brings it to the top. */
  sentTop: () => number | null
  alignSent: () => void
}

/** What a growing transcript does to a view at the end. */
export type ChatReadingHoldStep = 'follow' | 'stop' | 'align'

export class ChatReadingHold {
  private rows: ChatReadingHoldRows | undefined
  private transcriptKey: string | null | undefined = null
  /** The reader has been here before, so nothing in the chat is to be brought to the top. */
  private returning = false
  private opened = false
  private seenRevision: unknown
  private handledKey: string | null = null
  /** Sent, but the message has no row yet. */
  private awaitingSent = false

  /** Off while the chat follows every new message. */
  isOn(): boolean {
    return this.rows !== undefined
  }

  /** Another chat came on screen. */
  open(transcriptKey: string | undefined, returning: boolean): void {
    if (transcriptKey === this.transcriptKey) {
      return
    }
    this.transcriptKey = transcriptKey
    this.returning = returning
    this.opened = false
    this.handledKey = null
    this.awaitingSent = false
  }

  update(rows: ChatReadingHoldRows | undefined): void {
    this.rows = rows
    if (rows?.ready && !this.opened) {
      this.opened = true
      if (this.returning) {
        this.settle()
      }
    }
  }

  /** The reader is at the end: everything there now is old to them. */
  settle(): void {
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

  step({ scrollHeight, clientHeight }: ScrollGeometry): ChatReadingHoldStep {
    const { rows } = this
    if (!rows?.ready) {
      return 'follow'
    }
    if (rows.sentKey !== null && rows.sentKey !== this.handledKey) {
      const top = rows.sentTop()
      if (top === null || top > scrollHeight - clientHeight) {
        this.seenRevision = rows.revision
        return 'follow'
      }
      this.settle()
      return 'align'
    }
    if (this.awaitingSent || rows.revision === this.seenRevision) {
      this.seenRevision = rows.revision
      return 'follow'
    }
    return 'stop'
  }
}
