// Overhedge: where the per-server grants of Server -> Mac chat mail ('overhedge:chats') and the hub
// relay ('hub-relay:<B>') are kept. See src/shared/chat-routing/overhedge-hidden-features.ts.
//
// Until 1.4.287 they were rows of upstream's `paired_server_allowances`; upstream 1.4.291 removed
// that API. The default store here keeps nothing: every check is "not allowed" and a write is
// refused, so both features stay off. Bringing them back (option (a)) means a store on a fork-owned
// table behind this same interface; the callers do not change. Tests plug an in-memory store.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'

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

const HIDDEN_STORE: OverhedgeGrantStore = {
  hidden: true,
  isAllowed: () => false,
  set: () => {
    throw new OrchestrationError(
      'method_not_found',
      'This Orca cannot do this yet (hidden since 1.4.291). Nothing was changed.',
      { effectsApplied: false }
    )
  },
  list: () => []
}

let store: OverhedgeGrantStore = HIDDEN_STORE

export function overhedgeGrants(): OverhedgeGrantStore {
  return store
}

/** Tests only: a store to use instead of the hidden one; `null` puts the hidden one back. */
export function setOverhedgeGrantStoreForTests(next: OverhedgeGrantStore | null): void {
  store = next ?? HIDDEN_STORE
}

/** An in-memory store with the semantics the old allowance rows had (tests only). */
export function memoryOverhedgeGrantStore(): OverhedgeGrantStore {
  const rows = new Map<string, OverhedgeGrant>()
  const key = (serverKey: string, grantId: string) => `${serverKey}\0${grantId}`
  return {
    hidden: false,
    isAllowed: (_db, serverKey, grantId) => rows.get(key(serverKey, grantId))?.allowed === true,
    set: (_db, grant) => {
      rows.set(key(grant.serverKey, grant.grantId), { ...grant })
    },
    list: (_db, grantId) => [...rows.values()].filter((row) => row.grantId === grantId)
  }
}
