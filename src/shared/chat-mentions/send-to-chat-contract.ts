// Overhedge: "Send to chat…", a person's message into another open chat as agent mail. See
// OVERHEDGE.md, "Send to chat".
import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { isPluginChatText, PLUGIN_CHAT_TEXT_MAX } from '../plugins/workers/plugin-host-api-chat'

export const SEND_TO_CHAT_METHOD = 'agent.sendToChat'

/** What a person types; the same ceiling as plugin `chat.send`. */
export const SEND_TO_CHAT_MESSAGE_MAX = PLUGIN_CHAT_TEXT_MAX
/** The message plus the optional "this chat" note under it. */
export const SEND_TO_CHAT_BODY_MAX = SEND_TO_CHAT_MESSAGE_MAX + 1000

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

// A mail address another host's chat can be reached at: a chat's Orca session, or a terminal.
const RECIPIENT = /^(orca_session_id:[A-Za-z0-9_-]{8,128}|term_[A-Za-z0-9_-]+)$/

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

/** `probe: true` alone answers `{ probe: true }` and sends nothing: a desktop asks it once per host
 *  to tell an Orca with this method from one without (`method_not_found`). */
export const SendToChatParams = lazyZodSchema(() =>
  z.object({
    probe: z.literal(true).optional(),
    /** The structured chat the person sends from: the mail's sender, which replies come back to. */
    from: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/, 'invalid chat id').optional(),
    to: z.string().regex(RECIPIENT, 'invalid recipient').optional(),
    /** A paired server, as `orchestration send --on` takes it, when the recipient runs there. */
    on: z.string().min(1).max(256).optional(),
    kind: z.enum(SEND_TO_CHAT_KINDS).optional(),
    body: z.string().max(SEND_TO_CHAT_BODY_MAX).optional(),
    /** Stable across retries of one send, so a resend after a lost answer is not a second mail. */
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/, 'invalid request id').optional()
  })
)

export type SendToChatParamsInput = {
  from: string
  to: string
  on?: string
  kind: SendToChatKind
  body: string
  requestId: string
}

export type SendToChatWarning = { code: string; message: string }

export type SendToChatResult =
  | { probe: true }
  | {
      messageId: string
      to: string
      /** The paired server's name, when it went there. */
      server?: string
      warnings: SendToChatWarning[]
    }
