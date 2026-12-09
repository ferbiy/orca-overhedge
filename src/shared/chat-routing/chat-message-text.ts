// Overhedge: what `orca chat send` lets through, the same rules as the plugin `chat.send`. See
// OVERHEDGE.md, "Send to any chat by name".
import { isPluginChatText, PLUGIN_CHAT_TEXT_MAX } from '../plugins/workers/plugin-host-api-chat'

export const CHAT_MESSAGE_TEXT_MAX = PLUGIN_CHAT_TEXT_MAX
const CHAT_SUBJECT_MAX = 200

/** Why a message body or subject can't be sent; null when it can. */
export function chatMessageTextProblem(body: string, subject: string): string | null {
  if (body.length > CHAT_MESSAGE_TEXT_MAX) {
    return `The message is ${body.length} characters; at most ${CHAT_MESSAGE_TEXT_MAX} are sent. Nothing was sent.`
  }
  if (!isPluginChatText(body)) {
    return 'The message must be plain text: not empty, no control, bidi or invisible characters, and not starting with / (a chat would run it as a command). Nothing was sent.'
  }
  if (subject.length > CHAT_SUBJECT_MAX || subject.includes('\n') || !isPluginChatText(subject)) {
    return `The subject must be one line of plain text, at most ${CHAT_SUBJECT_MAX} characters, not starting with /. Nothing was sent.`
  }
  return null
}

/** The subject when none is given: the body's first line, shortened. */
export function defaultChatSubject(body: string): string {
  const first = body.trim().split('\n', 1)[0]!.trim()
  return first.length > 72 ? `${first.slice(0, 71)}\u2026` : first
}
