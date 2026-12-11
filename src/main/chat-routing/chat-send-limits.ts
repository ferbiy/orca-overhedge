// Overhedge: loop and abuse limits for every chat send path the fork owns (Send to chat, `orca chat
// send | reply`, the desktop hub relay). See OVERHEDGE.md, "Chat send limits and hub relay", and
// routing.md section 2.5.
//
// Limits live in memory, per host process: a restart forgets the counts. That is deliberate. The
// limits stop two agents ping-ponging or one agent flooding a chat within minutes; a counter that
// survives a restart would add a table and a migration for no practical gain, since a restart
// already interrupts any loop. Upstream orchestration mail (coordinator and worker mail) is never
// counted here: only the fork's own chat send paths call this.

/** At most this many messages per window from one sender to one recipient. */
export type ChatSendWindow = { limit: number; windowMs: number }

export const CHAT_SEND_WINDOWS: readonly ChatSendWindow[] = [
  { limit: 10, windowMs: 10 * 60_000 },
  { limit: 60, windowMs: 60 * 60_000 }
]

/** sender -> hub -> target: the hub never relays an item that was already relayed. */
export const CHAT_SEND_MAX_HOPS = 2

export type ChatSendLimitRefusal = {
  ok: false
  code: 'rate_limited' | 'too_many_hops'
  message: string
  retryInMs?: number
}

export type ChatSendLimitCheck = { ok: true } | ChatSendLimitRefusal

/** "2 min", "1 h 5 min": a wait the person can read; never "0 min". */
export function formatRetryWait(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  if (minutes < 60) {
    return `${minutes} min`
  }
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

export function rateLimitMessage(recipientName: string, retryInMs: number): string {
  return `Too many messages to ${recipientName}; try again in ${formatRetryWait(retryInMs)}. Nothing was sent.`
}

/** A relayed item carries how many hops it has taken; one more must stay within the cap. */
export function checkChatSendHops(hops: number | undefined): ChatSendLimitCheck {
  const taken = hops ?? 0
  if (!Number.isInteger(taken) || taken < 0 || taken + 1 > CHAT_SEND_MAX_HOPS) {
    return {
      ok: false,
      code: 'too_many_hops',
      message: `This message was already relayed (${taken} hop${taken === 1 ? '' : 's'}); a relayed message is never relayed again. Nothing was sent.`
    }
  }
  return { ok: true }
}

const KEYS_KEPT = 2_048

/** Sliding-window counts per (sender, recipient). `check` reads; `record` counts a send that went. */
export class ChatSendLimits {
  private readonly sent = new Map<string, number[]>()

  constructor(
    private readonly windows: readonly ChatSendWindow[] = CHAT_SEND_WINDOWS,
    private readonly now: () => number = Date.now
  ) {}

  private key(sender: string, recipient: string): string {
    return `${sender.trim().toLowerCase()}\0${recipient.trim().toLowerCase()}`
  }

  private recent(key: string, at: number): number[] {
    const longest = Math.max(...this.windows.map((window) => window.windowMs))
    const kept = (this.sent.get(key) ?? []).filter((time) => at - time < longest)
    if (kept.length === 0) {
      this.sent.delete(key)
    } else {
      this.sent.set(key, kept)
    }
    return kept
  }

  check(sender: string, recipient: string, recipientName = recipient): ChatSendLimitCheck {
    const at = this.now()
    const times = this.recent(this.key(sender, recipient), at)
    let retryInMs = 0
    for (const window of this.windows) {
      const inWindow = times.filter((time) => at - time < window.windowMs)
      if (inWindow.length >= window.limit) {
        // The send that frees a slot is the oldest one the window still counts.
        const freesAt = inWindow[inWindow.length - window.limit]! + window.windowMs
        retryInMs = Math.max(retryInMs, freesAt - at)
      }
    }
    if (retryInMs > 0) {
      return {
        ok: false,
        code: 'rate_limited',
        message: rateLimitMessage(recipientName, retryInMs),
        retryInMs
      }
    }
    return { ok: true }
  }

  record(sender: string, recipient: string): void {
    const at = this.now()
    const key = this.key(sender, recipient)
    const times = this.recent(key, at)
    times.push(at)
    this.sent.set(key, times)
    if (this.sent.size > KEYS_KEPT) {
      const oldest = this.sent.keys().next().value
      if (oldest !== undefined) {
        this.sent.delete(oldest)
      }
    }
  }

  /** Check and, when allowed, count it in one step (for paths that send right after). */
  take(sender: string, recipient: string, recipientName = recipient): ChatSendLimitCheck {
    const checked = this.check(sender, recipient, recipientName)
    if (checked.ok) {
      this.record(sender, recipient)
    }
    return checked
  }
}

/** This host process's counts, shared by every fork send path running in it. */
export const chatSendLimits = new ChatSendLimits()

export type ChatSendAuditEntry = {
  /** Where this line is written: `sender` host or the `hub`. */
  role: 'sender' | 'hub'
  path: 'send-to-chat' | 'chat-send' | 'chat-reply' | 'hub-relay'
  host: string
  target: string
  route: string
  length: number
  outcome: string
}

/** One line per send: host, target, length and route; never the message itself. */
export function formatChatSendAudit(entry: ChatSendAuditEntry): string {
  return `[overhedge:chat-send] role=${entry.role} path=${entry.path} host=${JSON.stringify(entry.host)} target=${JSON.stringify(entry.target)} route=${entry.route} length=${entry.length} outcome=${entry.outcome}`
}

export function auditChatSend(entry: ChatSendAuditEntry): void {
  console.info(formatChatSendAudit(entry))
}
