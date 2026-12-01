// Overhedge: whether a person on this desktop lets a paired server's chats message the chats here.
// See OVERHEDGE.md, "Server -> Mac chat delivery".
//
// Kept in upstream's per-server allowance table under a reserved id no bot can have (bot ids are
// `[\w-]+`), so it follows the server through a re-pair (`rerouteServer`), goes with the pairing
// (`forgetServerRoute`), and is a reason for the pull loop to keep pulling that server, all with no
// upstream change. `always = 0` once a person turned it off: the loop still pulls once more, and the
// server hears "not allowed" instead of keeping the last chat list it was told.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  allowServer,
  isServerAllowed,
  removeServerAllowance
} from '../runtime/orchestration/db/federation/paired-server-asks-store'

export const CLIENT_CHAT_GRANT_ID = 'overhedge:chats'

export function isClientChatServerAllowed(db: OrchestrationDb, serverKey: string): boolean {
  return isServerAllowed(db, serverKey, CLIENT_CHAT_GRANT_ID)
}

export function setClientChatServerAllowed(
  db: OrchestrationDb,
  server: { serverKey: string; environmentId: string },
  allowed: boolean
): void {
  if (allowed) {
    allowServer(db, { ...server, botId: CLIENT_CHAT_GRANT_ID })
  } else {
    removeServerAllowance(db, server.serverKey, CLIENT_CHAT_GRANT_ID)
  }
}

/** Every pairing a person allowed (or once allowed) to message the chats here. */
export function listClientChatGrants(
  db: OrchestrationDb
): { serverKey: string; environmentId: string; allowed: boolean }[] {
  return db.db
    .prepare(
      `SELECT server_key, environment_id, always FROM paired_server_allowances
       WHERE bot_id = ? ORDER BY created_at, server_key`
    )
    .all(CLIENT_CHAT_GRANT_ID)
    .map((row) => ({
      serverKey: String(row.server_key),
      environmentId: String(row.environment_id),
      allowed: Number(row.always) === 1
    }))
}
