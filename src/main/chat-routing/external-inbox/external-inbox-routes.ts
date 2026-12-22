// Overhedge: external inbox principals and routes in the inbox file. A route binds one principal
// and source to one exact chat (its Orca session, running session and context epoch) under a
// generation; nothing here resolves names. See OVERHEDGE.md, "External inbox".
import type { ExternalInboxRouteView } from '../../../shared/chat-routing/external-inbox-contract'
import { inTransaction, type ExternalInboxDb } from './external-inbox-db'

export type RouteState = 'active' | 'fenced' | 'removed'

export type RouteRow = {
  route_id: string
  principal: string
  generation: number
  state: RouteState
  reason: string | null
  chat_label: string
  orca_session_id: string
  session_id: string
  epoch: string
  agent: string
  workspace: string | null
  host_label: string
  window_started_at: number | null
  next_seq: number
  next_batch_seq: number
}

export type PrincipalRow = { principal: string; source: string; key_hash: string }

/** The chat a route binds, as route add or rebind resolved it. */
export type RouteBinding = {
  chatLabel: string
  orcaSessionId: string
  sessionId: string
  epoch: string
  agent: string
  workspace: string | null
  hostLabel: string
}

export class ExternalInboxRouteError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
  }
}

export function readPrincipal(db: ExternalInboxDb, principal: string): PrincipalRow | null {
  const row = db
    .prepare('SELECT principal, source, key_hash FROM principals WHERE principal = ?')
    .get(principal)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  return (row as PrincipalRow | undefined) ?? null
}

export function readRoute(db: ExternalInboxDb, routeId: string): RouteRow | null {
  const row = db.prepare('SELECT * FROM routes WHERE route_id = ?').get(routeId)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  return (row as RouteRow | undefined) ?? null
}

export function listRoutes(db: ExternalInboxDb): RouteRow[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  return db.prepare('SELECT * FROM routes ORDER BY route_id').all() as RouteRow[]
}

export function addPrincipal(
  db: ExternalInboxDb,
  input: { principal: string; source: string; keyHash: string },
  now: number
): void {
  if (readPrincipal(db, input.principal)) {
    throw new ExternalInboxRouteError(
      'principal_exists',
      `Principal ${input.principal} already exists; rotate its key with \`orca chat external-principal rotate\`.`
    )
  }
  db.prepare(
    'INSERT INTO principals (principal, source, key_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(input.principal, input.source, input.keyHash, now, now)
}

export function rotatePrincipalKey(
  db: ExternalInboxDb,
  input: { principal: string; keyHash: string },
  now: number
): void {
  const changed = db
    .prepare('UPDATE principals SET key_hash = ?, updated_at = ? WHERE principal = ?')
    .run(input.keyHash, now, input.principal).changes
  if (changed === 0) {
    throw new ExternalInboxRouteError('principal_unknown', `No principal ${input.principal}.`)
  }
}

export function addRoute(
  db: ExternalInboxDb,
  input: { routeId: string; principal: string; binding: RouteBinding },
  now: number
): RouteRow {
  return inTransaction(db, () => {
    if (!readPrincipal(db, input.principal)) {
      throw new ExternalInboxRouteError('principal_unknown', `No principal ${input.principal}.`)
    }
    if (readRoute(db, input.routeId)) {
      throw new ExternalInboxRouteError(
        'route_exists',
        `Route ${input.routeId} already exists; a route id is never reused. Rebind it, or add a new id.`
      )
    }
    const b = input.binding
    db.prepare(
      `INSERT INTO routes (route_id, principal, generation, state, chat_label, orca_session_id,
        session_id, epoch, agent, workspace, host_label, created_at, updated_at)
       VALUES (?, ?, 1, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.routeId,
      input.principal,
      b.chatLabel,
      b.orcaSessionId,
      b.sessionId,
      b.epoch,
      b.agent,
      b.workspace,
      b.hostLabel,
      now,
      now
    )
    return readRoute(db, input.routeId)!
  })
}

/** A new generation for a route: the chat it now binds. Pending input of older generations stays
 *  fenced unless `carry` moves it, by the owner's explicit choice, to the new generation. */
export function rebindRoute(
  db: ExternalInboxDb,
  input: { routeId: string; binding: RouteBinding; carry: boolean },
  now: number
): { route: RouteRow; carried: number } {
  return inTransaction(db, () => {
    const route = readRoute(db, input.routeId)
    if (!route || route.state === 'removed') {
      throw new ExternalInboxRouteError('route_unknown', `No active route ${input.routeId}.`)
    }
    const generation = route.generation + 1
    const b = input.binding
    db.prepare(
      `UPDATE routes SET generation = ?, state = 'active', reason = NULL, chat_label = ?,
        orca_session_id = ?, session_id = ?, epoch = ?, agent = ?, workspace = ?, host_label = ?,
        updated_at = ? WHERE route_id = ?`
    ).run(
      generation,
      b.chatLabel,
      b.orcaSessionId,
      b.sessionId,
      b.epoch,
      b.agent,
      b.workspace,
      b.hostLabel,
      now,
      input.routeId
    )
    // Everything still owed to the old generation is fenced first; only `carry` brings it back.
    db.prepare(
      `UPDATE records SET state = 'fenced', reason = 'route_rebound'
       WHERE route_id = ? AND state = 'pending' AND generation < ?`
    ).run(input.routeId, generation)
    let carried = 0
    if (input.carry) {
      carried = Number(
        db
          .prepare(
            `UPDATE records SET state = 'pending', reason = NULL, generation = ?, batch_id = NULL
             WHERE route_id = ? AND state = 'fenced'`
          )
          .run(generation, input.routeId).changes
      )
      if (carried > 0) {
        db.prepare(
          'UPDATE routes SET window_started_at = COALESCE(window_started_at, ?) WHERE route_id = ?'
        ).run(now, input.routeId)
      }
    }
    return { route: readRoute(db, input.routeId)!, carried }
  })
}

/** Stops intake and delivery; every accepted record is kept (fenced), never deleted. */
export function removeRoute(db: ExternalInboxDb, routeId: string, now: number): RouteRow {
  return inTransaction(db, () => {
    const route = readRoute(db, routeId)
    if (!route) {
      throw new ExternalInboxRouteError('route_unknown', `No route ${routeId}.`)
    }
    db.prepare(
      `UPDATE routes SET state = 'removed', reason = 'route_removed', window_started_at = NULL,
        updated_at = ? WHERE route_id = ?`
    ).run(now, routeId)
    db.prepare(
      `UPDATE records SET state = 'fenced', reason = 'route_removed'
       WHERE route_id = ? AND state = 'pending'`
    ).run(routeId)
    return readRoute(db, routeId)!
  })
}

/** The chat was replaced, cleared or deleted under the route: delivery stops until a rebind. */
export function fenceRoute(
  db: ExternalInboxDb,
  routeId: string,
  reason: string,
  now: number
): void {
  db.prepare(
    `UPDATE routes SET state = 'fenced', reason = ?, updated_at = ?
     WHERE route_id = ? AND state = 'active'`
  ).run(reason, now, routeId)
}

export function routeView(
  db: ExternalInboxDb,
  route: RouteRow,
  source: string
): ExternalInboxRouteView {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const pending = db
    .prepare("SELECT COUNT(*) AS n FROM records WHERE route_id = ? AND state = 'pending'")
    .get(route.route_id) as { n: number }
  return {
    route_id: route.route_id,
    principal: route.principal,
    source,
    generation: route.generation,
    state: route.state,
    ...(route.reason ? { reason: route.reason } : {}),
    chat: {
      label: route.chat_label,
      orca_session_id: route.orca_session_id,
      session_id: route.session_id,
      agent: route.agent,
      workspace: route.workspace,
      host: route.host_label
    },
    pending: Number(pending.n)
  }
}
