// Overhedge: with "Follow new messages" off, a chat follows only from the reader's own message until
// that message reaches the top, then holds still, so a reader who walked away finds it there. A chat
// they come back to with something new in it opens at that message too.
import type { ScrollGeometry } from '../../native-chat/viewport/scroll/native-chat-autoscroll'

export type ChatReadingHoldRows = {
  /** Loaded and current; until then an opening chat rests at the end as usual. */
  ready: boolean
  /** Changes with the rows, not with their measurement. */
  revision: unknown
  /** What the newest row says, alike across reads of the same rows. */
  newest: () => string
  /** The reader's newest own message. */
  sentKey: string | null
  /** The offset that brings it to the top. */
  sentTop: () => number | null
  alignSent: () => void
}

/** What the reader had seen when they left a chat; kept with its tab. */
export type ChatLeft = { newest: string | undefined; handledKey: string | null; awaitingSent: boolean }

/** What a growing transcript does to a view at the end. */
export type ChatReadingHoldStep = 'follow' | 'stop' | 'align'

export class ChatReadingHold {
  private rows: ChatReadingHoldRows | undefined
  private left: { current: ChatLeft | undefined } = { current: undefined }
  private restores = (): boolean => false
  private opened = false
  /** The rows last on screen with the view at their end. */
  private read: ChatReadingHoldRows | undefined
  private handledKey: string | null = null
  /** Sent, but the message has no row yet. */
  private awaitingSent = false

  update(rows: ChatReadingHoldRows | undefined): void {
    this.rows = rows
  }

  /** The chat came on screen; its first step with current rows decides where it lands. */
  open(
    left: { current: ChatLeft | undefined },
    /** A remembered place in the middle is about to be restored. */
    restores: () => boolean
  ): void {
    this.left = left
    this.restores = restores
    this.opened = false
    this.read = undefined
    this.handledKey = left.current?.handledKey ?? null
    this.awaitingSent = left.current?.awaitingSent ?? false
  }

  leave(): void {
    if (this.opened) {
      const { handledKey, awaitingSent } = this
      this.left.current = { newest: this.read?.newest(), handledKey, awaitingSent }
    }
  }

  /** The reader is at the end: everything there now is old to them. */
  settle(): void {
    this.opened ||= this.rows?.ready === true
    this.read = this.rows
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
    if (!this.opened) {
      this.opened = true
      if (this.restores()) {
        this.settle()
      } else if (!this.awaitingSent && this.left.current?.newest !== rows.newest()) {
        this.handledKey = null
      }
      this.read = rows
    }
    if (rows.sentKey !== null && rows.sentKey !== this.handledKey) {
      const top = rows.sentTop()
      if (top === null || top > scrollHeight - clientHeight) {
        this.read = rows
        return 'follow'
      }
      this.settle()
      return 'align'
    }
    if (this.awaitingSent || rows.revision === this.read?.revision) {
      this.read = rows
      return 'follow'
    }
    return 'stop'
  }
}
