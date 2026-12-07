// Overhedge: whether a person on this desktop lets a paired server's chats message the chats here.
// See OVERHEDGE.md, "Server -> Mac chat delivery".
//
// Kept in the fork's grant table (overhedge-grants.ts, kind 'chats'; upstream's per-bot allowance
// store it lived in until 1.4.287 is gone since 1.4.291). Off again (`allowed = false`) once a person
// turned it off: the row keeps the pull loop running, so the server hears "not allowed" instead of
// keeping the last chat list it was told.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { CLIENT_CHAT_GRANT_ID, overhedgeGrants } from './overhedge-grants'

export { CLIENT_CHAT_GRANT_ID }

export function isClientChatServerAllowed(db: OrchestrationDb, serverKey: string): boolean {
  return overhedgeGrants().isAllowed(db, serverKey, CLIENT_CHAT_GRANT_ID)
}

export function setClientChatServerAllowed(
  db: OrchestrationDb,
  server: { serverKey: string; environmentId: string },
  allowed: boolean
): void {
  overhedgeGrants().set(db, { ...server, grantId: CLIENT_CHAT_GRANT_ID, allowed })
}

/** Every pairing a person allowed (or once allowed) to message the chats here. */
export function listClientChatGrants(
  db: OrchestrationDb
): { serverKey: string; environmentId: string; allowed: boolean }[] {
  return overhedgeGrants()
    .list(db, CLIENT_CHAT_GRANT_ID)
    .map(({ serverKey, environmentId, allowed }) => ({ serverKey, environmentId, allowed }))
}
