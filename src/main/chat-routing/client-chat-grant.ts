// Overhedge: whether a person on this desktop lets a paired server's chats message the chats here.
// See OVERHEDGE.md, "Server -> Mac chat delivery".
//
// Hidden since 1.4.291, returning on a fork-owned grant table: the grant lived in upstream's
// per-bot allowance store under the reserved id below, which 1.4.291 removed. It is now kept by
// overhedge-grants.ts, whose default store allows nothing and writes nothing, so every server hears
// "not allowed" and its chat mail is declined. Off again (`allowed = false`) once a person turned it
// off, so the loop still pulls once more and the server hears "not allowed".
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { overhedgeGrants } from './overhedge-grants'

export const CLIENT_CHAT_GRANT_ID = 'overhedge:chats'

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
