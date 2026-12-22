// Overhedge: where the per-server grants of Server -> Mac chat mail ('overhedge:chats') and the hub
// relay ('hub-relay:<B>') are kept. See overhedge-chat-grants-sql.ts and OVERHEDGE.md.
//
// Until 1.4.287 they were rows of upstream's `paired_server_allowances`; upstream 1.4.291 removed
// that API, and build 60 hid both features. Since then they live in the fork's own
// `overhedge_chat_grants` table, with the same narrow scope: 'overhedge:chats' is kind 'chats',
// 'hub-relay:<B>' is kind 'relay' with target B. Callers see only this interface. The hidden store
// stays as the switch to hide both again (it allows nothing and refuses writes); tests may plug an
// in-memory store.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'

/** Server -> Mac chat mail: chats on that server may message the chats here. */
export const CLIENT_CHAT_GRANT_ID = 'overhedge:chats'
/** Hub relay: `hub-relay:<B's environment id>`, that server may relay to B through this computer. */
export const HUB_RELAY_GRANT_PREFIX = 'hub-relay:'

export type OverhedgeGrant = {
  serverKey: string
  environmentId: string
  grantId: string
  allowed: boolean
}

export type OverhedgeGrantStore = {
  /** True while the features built on these grants are hidden. */
  hidden: boolean
  isAllowed: (db: OrchestrationDb, serverKey: string, grantId: string) => boolean
  set: (db: OrchestrationDb, grant: OverhedgeGrant) => void
  list: (db: OrchestrationDb, grantId: string) => OverhedgeGrant[]
}

type GrantKey = { kind: 'chats' | 'relay'; target: string }

/** The table's key for a grant id; anything else is no grant of ours. */
function grantKey(grantId: string): GrantKey {
  if (grantId === CLIENT_CHAT_GRANT_ID) {
    return { kind: 'chats', target: '' }
  }
  if (
    grantId.startsWith(HUB_RELAY_GRANT_PREFIX) &&
    grantId.length > HUB_RELAY_GRANT_PREFIX.length
  ) {
    return { kind: 'relay', target: grantId.slice(HUB_RELAY_GRANT_PREFIX.length) }
  }
  throw new OrchestrationError('invalid_argument', `${grantId} is not an Overhedge grant.`, {
    effectsApplied: false
  })
}

/** The grants in the fork's own table (the default). */
export const TABLE_STORE: OverhedgeGrantStore = {
  hidden: false,
  isAllowed: (db, serverKey, grantId) => {
    const key = grantKey(grantId)
    const row = db.db
      .prepare(
        `SELECT allowed FROM overhedge_chat_grants
         WHERE server_key = ? AND kind = ? AND target_environment_id = ?`
      )
      .get(serverKey, key.kind, key.target)
    return row !== undefined && Number(row.allowed) === 1
  },
  set: (db, grant) => {
    const key = grantKey(grant.grantId)
    db.db
      .prepare(
        `INSERT INTO overhedge_chat_grants
           (server_key, kind, target_environment_id, environment_id, allowed)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(server_key, kind, target_environment_id) DO UPDATE SET
           environment_id = excluded.environment_id,
           allowed = excluded.allowed,
           updated_at = datetime('now')`
      )
      .run(grant.serverKey, key.kind, key.target, grant.environmentId, grant.allowed ? 1 : 0)
  },
  list: (db, grantId) => {
    const key = grantKey(grantId)
    return db.db
      .prepare(
        `SELECT server_key, environment_id, allowed FROM overhedge_chat_grants
         WHERE kind = ? AND target_environment_id = ? ORDER BY rowid`
      )
      .all(key.kind, key.target)
      .map((row) => ({
        serverKey: String(row.server_key),
        environmentId: String(row.environment_id),
        grantId,
        allowed: Number(row.allowed) === 1
      }))
  }
}

/** Both features hidden: nothing is allowed and nothing is written. */
export const HIDDEN_STORE: OverhedgeGrantStore = {
  hidden: true,
  isAllowed: () => false,
  set: () => {
    throw new OrchestrationError(
      'method_not_found',
      'This Orca cannot do this yet. Nothing was changed.',
      { effectsApplied: false }
    )
  },
  list: () => []
}

let store: OverhedgeGrantStore = TABLE_STORE

export function overhedgeGrants(): OverhedgeGrantStore {
  return store
}

/** Tests only: a store to use instead of the table; `null` puts the table back. */
export function setOverhedgeGrantStoreForTests(next: OverhedgeGrantStore | null): void {
  store = next ?? TABLE_STORE
}
