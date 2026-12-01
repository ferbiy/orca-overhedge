// Overhedge: "Send to chat...", a person's message into another open chat as agent mail. See
// OVERHEDGE.md, "Send to chat".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { isPluginChatText, PLUGIN_CHAT_TEXT_MAX } from '../plugins/workers/plugin-host-api-chat'

export const SEND_TO_CHAT_METHOD = 'agent.sendToChat'

/** What a person types; the same ceiling as plugin `chat.send`. */
export const SEND_TO_CHAT_MESSAGE_MAX = PLUGIN_CHAT_TEXT_MAX
/** A chat's name as the first line quotes it. */
export const SEND_TO_CHAT_LABEL_MAX = 120

/** The three kinds a person picks, as orchestration mail types them. */
export const SEND_TO_CHAT_KINDS = ['message', 'question', 'handoff'] as const
export type SendToChatKind = (typeof SEND_TO_CHAT_KINDS)[number]

const MAIL_TYPES = { message: 'status', question: 'question', handoff: 'handoff' } as const
export type SendToChatMailType = (typeof MAIL_TYPES)[SendToChatKind]

export function sendToChatMailType(kind: SendToChatKind): SendToChatMailType {
  return MAIL_TYPES[kind]
}

/** The subject says a person wrote it, so the recipient never takes it for the sending agent's. */
export function sendToChatSubject(kind: SendToChatKind): string {
  switch (kind) {
    case 'message':
      return 'Message from the user'
    case 'question':
      return 'Question from the user'
    case 'handoff':
      return 'Handoff from the user'
  }
}

/** One line, printable, bounded: a chat name as the mail quotes it. */
export function sendToChatLabel(label: string): string {
  const flat = [...label.replace(/[\r\n\u2028\u2029\t]/g, ' ')]
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 32 && !(code >= 127 && code <= 159)
    })
    .join('')
    .replace(/"/g, "'")
    .trim()
  return flat.length > SEND_TO_CHAT_LABEL_MAX
    ? `${flat.slice(0, SEND_TO_CHAT_LABEL_MAX - 1)}\u2026`
    : flat
}

/** The mail's body: who wrote it and where, then the person's words, then the optional note that
 *  names the sending chat. */
export function sendToChatBody(args: {
  fromLabel: string
  message: string
  /** The sending chat's mail address, when the person ticked "Include a link to this chat". */
  link?: { address: string; sameHost: boolean }
}): string {
  const label = sendToChatLabel(args.fromLabel) || 'a chat'
  const lines = [`Written by the user in Orca, via chat "${label}"`, '', args.message]
  if (args.link) {
    lines.push(
      '',
      args.link.sameHost
        ? `[Orca chat "${label}": ${args.link.address} \u2014 reply to this message, or message it with orca orchestration send --to ${args.link.address}]`
        : `[Orca chat "${label}" on the user's computer \u2014 reply to this message to reach it]`
    )
  }
  return lines.join('\n')
}

// A mail address another chat can be reached at: a chat's Orca session, or a terminal.
const RECIPIENT = /^(orca_session_id:[A-Za-z0-9_-]{8,128}|term_[A-Za-z0-9_-]+)$/

export function isSendToChatRecipient(address: string): boolean {
  return RECIPIENT.test(address)
}

export type SendToChatTextProblem = 'empty' | 'too-long' | 'slash' | 'characters'

/** Why the typed message can't be sent as it is; null when it can. Same rules as `chat.send`:
 *  plain lines, no leading `/` (mail must never run a command), at most 4000 characters. */
export function sendToChatTextProblem(
  text: string,
  max = SEND_TO_CHAT_MESSAGE_MAX
): SendToChatTextProblem | null {
  if (text.trim().length === 0) {
    return 'empty'
  }
  if (text.length > max) {
    return 'too-long'
  }
  if (text.trimStart().startsWith('/')) {
    return 'slash'
  }
  return isPluginChatText(text) ? null : 'characters'
}

export function describeSendToChatTextProblem(problem: SendToChatTextProblem): string {
  switch (problem) {
    case 'empty':
      return 'The message is empty.'
    case 'too-long':
      return `The message is longer than ${SEND_TO_CHAT_MESSAGE_MAX} characters.`
    case 'slash':
      return 'A message may not start with "/": the chat would run it as a command.'
    case 'characters':
      return 'The message holds characters a chat would not show as text.'
  }
}

const SESSION_ID = /^[A-Za-z0-9_-]{8,128}$/

/** `probe: true` alone answers `{ probe: true }` and sends nothing: the desktop asks once to tell
 *  an Orca with this method from one without (`method_not_found`) or a caller it refuses. */
export const SendToChatParams = lazyZodSchema(() =>
  z.object({
    probe: z.literal(true).optional(),
    /** The structured chat on this host the person sends from: the mail's sender, which replies
     *  come back to. */
    from: z.string().regex(SESSION_ID, 'invalid chat id').optional(),
    /** The sending chat's name as the person sees it, for the mail's first line. */
    fromLabel: z.string().max(1000).optional(),
    to: z.string().regex(RECIPIENT, 'invalid recipient').optional(),
    /** A paired server, as `orchestration send --on` takes it, when the recipient runs there. */
    on: z.string().min(1).max(256).optional(),
    /** The recipient's name as the picker shows it, for a refusal such as the send limit's. */
    toLabel: z.string().max(1000).optional(),
    kind: z.enum(SEND_TO_CHAT_KINDS).optional(),
    message: z.string().max(SEND_TO_CHAT_MESSAGE_MAX).optional(),
    includeLink: z.boolean().optional(),
    /** Stable across retries of one send, so a resend after a lost answer is not a second mail. */
    requestId: z.string().regex(SESSION_ID, 'invalid request id').optional()
  })
)

export type SendToChatRequest = {
  from: string
  fromLabel: string
  to: string
  on?: string
  toLabel?: string
  kind: SendToChatKind
  message: string
  includeLink: boolean
  requestId: string
}

export type SendToChatWarning = { code: string; message: string }

export type SendToChatReceipt = {
  messageId: string
  to: string
  /** The paired server's name, when it went there. */
  server?: string
  warnings: SendToChatWarning[]
}

export type SendToChatResult = { probe: true } | SendToChatReceipt

/** What the toast says happened. `queued`: accepted while the recipient runs a turn, so it reads
 *  the mail when that turn ends. */
export type SendToChatDelivery =
  | { state: 'delivered' }
  | { state: 'queued' }
  | { state: 'held'; reason: string }
  | { state: 'refused'; reason: string }

/** The receipt as the person reads it: a hold the delivery gate reported wins; otherwise a
 *  recipient busy at send time has it queued behind its turn. */
export function sendToChatDelivery(
  receipt: SendToChatReceipt,
  recipientWorking: boolean
): SendToChatDelivery {
  const held = receipt.warnings.find(
    (warning) => warning.code === 'recipient_delivery_held' || warning.code.includes('unknown')
  )
  if (held) {
    return { state: 'held', reason: held.message }
  }
  return recipientWorking ? { state: 'queued' } : { state: 'delivered' }
}
