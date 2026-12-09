// Overhedge: server -> Mac chat delivery. A desktop names its open chats on its pulls from a paired
// server (next to its bot roster), and that server's agents can then mail those chats with
// `--on-client`. See OVERHEDGE.md, "Server -> Mac chat delivery".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { openChatRowOf, type OpenChatRow } from '../chat-mentions/open-chat-contracts'
import { CHAT_TERMINAL_ADDRESS } from './chat-address'

/** The most chats a desktop names on one pull; the newest go first. */
export const CLIENT_CHAT_ROSTER_MAX = 200

/** How long mail for a desktop's chat waits on the server while that desktop is away. */
export const CLIENT_CHAT_QUEUE_TTL_MS = 24 * 60 * 60 * 1000

/** The warning a receipt carries when the desktop is away and the mail waits on the server. */
export const CLIENT_CHAT_QUEUED_WARNING = 'client_chat_queued'

/** The field a pull's `clientAsks` carries. `allowed`: whether a person on the desktop lets this
 *  server's chats message its chats; `rows` is empty unless they do. An older desktop omits the
 *  field, so the server knows it can't take chat mail; a malformed one is dropped, never the pull. */
export const ClientChatRosterWire = lazyZodSchema(() =>
  z.object({
    allowed: z.boolean(),
    rows: z.array(z.unknown()).max(CLIENT_CHAT_ROSTER_MAX)
  })
)
export type ClientChatRosterWire = z.infer<typeof ClientChatRosterWire>

const CHAT_SESSION_ADDRESS = /^orca_session_id:[A-Za-z0-9_-]{8,128}$/

/** A chat (`orca_session_id:`) or terminal (`term_`) address, as `--on-client --to` takes it. */
export function isClientChatTarget(to: string | undefined): to is string {
  return to !== undefined && (CHAT_SESSION_ADDRESS.test(to) || CHAT_TERMINAL_ADDRESS.test(to))
}

/** The rows a server keeps from a pull: only what parses, only mail addresses, no host-local hints. */
export function clientChatRowsOf(rows: readonly unknown[]): OpenChatRow[] {
  return rows.flatMap((raw) => {
    const row = openChatRowOf(raw)
    if (!row || !isClientChatTarget(row.address)) {
      return []
    }
    const { claudePeer: _peer, chatSessionId: _session, repo: _repo, ...kept } = row
    return [kept]
  })
}

/** What a desktop sends: its newest chats first, trimmed of what only means something on it. */
export function clientChatRosterOf(
  allowed: boolean,
  rows: readonly OpenChatRow[]
): ClientChatRosterWire {
  if (!allowed) {
    return { allowed: false, rows: [] }
  }
  return {
    allowed: true,
    rows: clientChatRowsOf([...rows].sort((a, b) => b.updatedAt - a.updatedAt)).slice(
      0,
      CLIENT_CHAT_ROSTER_MAX
    )
  }
}
