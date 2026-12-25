// Overhedge: server -> Mac chat delivery. A desktop names its open chats on its pulls from a paired
// server (next to its bot roster), and that server's agents can then mail those chats with
// `--on-client`. See OVERHEDGE.md, "Server -> Mac chat delivery".
import { openChatRowOf, type OpenChatRow } from '../chat-mentions/open-chat-contracts'
import { CHAT_TERMINAL_ADDRESS } from './chat-address'
import { CLIENT_CHAT_ROSTER_MAX, type ClientChatRosterWire } from './client-chat-roster-wire'

export { CLIENT_CHAT_ROSTER_MAX, ClientChatRosterWire } from './client-chat-roster-wire'

/** How long mail for a desktop's chat waits on the server while that desktop is away. */
export const CLIENT_CHAT_QUEUE_TTL_MS = 24 * 60 * 60 * 1000

/** The warning a receipt carries when the desktop is away and the mail waits on the server. */
export const CLIENT_CHAT_QUEUED_WARNING = 'client_chat_queued'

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
