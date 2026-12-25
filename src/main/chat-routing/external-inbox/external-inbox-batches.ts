// Overhedge: external inbox batches. Sealing takes a route's pending records (queue order, within
// the prompt budget) into one immutable batch with its rendered prompt in one transaction; each
// delivery attempt's operation id is saved before the chat is called, so a restart reconciles that
// same operation and never sends under a new id what may already be admitted. See OVERHEDGE.md,
// "External inbox".
import {
  compareExternalRecords,
  renderExternalInboxBatch,
  takeBatchWithinBudget,
  type ExternalInboxRenderRecord
} from '../../../shared/chat-routing/external-inbox-render'
import { inTransaction, type ExternalInboxDb } from './external-inbox-db'
import { newBatchId, newNonce } from './external-inbox-keys'
import type { StoredRecordMeta } from './external-inbox-intake-plan'
import { readPrincipal, readRoute, type RouteRow } from './external-inbox-routes'

export type BatchState = 'sealed' | 'admitted' | 'refused' | 'fenced' | 'unknown'
export type BatchTurnState =
  | 'queued'
  | 'submitted'
  | 'turn_started'
  | 'turn_finished'
  | 'fenced'
  | 'returned'
  | 'unproven'

export type BatchRow = {
  batch_id: string
  route_id: string
  batch_seq: number
  generation: number
  session_id: string
  epoch: string
  prompt: string
  record_count: number
  state: BatchState
  reason: string | null
  attempt: number
  operation_id: string | null
  fence: number | null
  command_fp: string | null
  next_attempt_at: number | null
  turn_state: BatchTurnState | null
  turn_outcome: string | null
  sealed_at: number
  admitted_at: number | null
}

type RecordRow = {
  record_id: string
  seq: number
  meta_json: string
  text: string | null
}

/** Every external id the helper sent for a record, in the order they were seen. */
export function externalIdsOf(db: ExternalInboxDb, recordId: string): string[] {
  const query = db.prepare(
    'SELECT external_id FROM observations WHERE record_id = ? ORDER BY observed_at, external_id'
  )
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const rows = query.all(recordId) as { external_id: string }[]
  return rows.map((row) => row.external_id)
}

function renderRecordOf(db: ExternalInboxDb, row: RecordRow): ExternalInboxRenderRecord {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the inbox wrote this JSON itself, from this type, in the same file.
  const meta = JSON.parse(row.meta_json) as StoredRecordMeta
  return {
    record_id: row.record_id,
    seq: Number(row.seq),
    external_ids: externalIdsOf(db, row.record_id),
    message_version_id: meta.message_version_id,
    team_id: meta.team_id,
    receiving_app_id: meta.receiving_app_id,
    channel_id: meta.channel_id,
    message_ts: meta.message_ts,
    version_ts: meta.version_ts,
    thread_ts: meta.thread_ts,
    event: meta.event,
    author: meta.author,
    text: row.text ?? ''
  }
}

export function pendingCount(db: ExternalInboxDb, routeId: string): number {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM records WHERE route_id = ? AND state = 'pending'")
    .get(routeId) as { n: number }
  return Number(row.n)
}

/** The route's batch still owed a definite outcome: sealed, unknown or refused (retrying). */
export function openBatch(db: ExternalInboxDb, routeId: string): BatchRow | null {
  const row = db
    .prepare(
      "SELECT * FROM batches WHERE route_id = ? AND state IN ('sealed', 'unknown', 'refused') ORDER BY batch_seq LIMIT 1"
    )
    .get(routeId)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  return (row as BatchRow | undefined) ?? null
}

export function readBatch(db: ExternalInboxDb, batchId: string): BatchRow | null {
  return (
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    (db.prepare('SELECT * FROM batches WHERE batch_id = ?').get(batchId) as BatchRow | undefined) ??
    null
  )
}

/** Seals the route's eligible pending records into one batch, or null when there are none. */
export function sealBatch(
  db: ExternalInboxDb,
  input: { routeId: string; now: number; epoch: string; budgetBytes?: number }
): BatchRow | null {
  return inTransaction(db, () => {
    const route = readRoute(db, input.routeId)
    if (!route || route.state !== 'active') {
      return null
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const rows = db
      .prepare(
        "SELECT record_id, seq, meta_json, text FROM records WHERE route_id = ? AND state = 'pending' AND generation = ? ORDER BY seq"
      )
      .all(route.route_id, route.generation) as RecordRow[]
    if (rows.length === 0) {
      db.prepare('UPDATE routes SET window_started_at = NULL WHERE route_id = ?').run(
        route.route_id
      )
      return null
    }
    // Which records: queue order within the budget. How they read: Slack order.
    const taken = takeBatchWithinBudget(
      rows.map((row) => renderRecordOf(db, row)),
      input.budgetBytes
    )
    const ordered = [...taken].sort(compareExternalRecords)
    const batchId = newBatchId()
    const batchSeq = route.next_batch_seq
    const prompt = renderExternalInboxBatch({
      batchId,
      batchSeq,
      source: readPrincipal(db, route.principal)?.source ?? 'slack',
      principal: route.principal,
      routeId: route.route_id,
      generation: route.generation,
      chatLabel: route.chat_label,
      nonce: newNonce(),
      records: ordered
    })
    db.prepare(
      `INSERT INTO batches (batch_id, route_id, batch_seq, generation, session_id, epoch, prompt,
        record_count, state, sealed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sealed', ?)`
    ).run(
      batchId,
      route.route_id,
      batchSeq,
      route.generation,
      route.session_id,
      input.epoch,
      prompt,
      taken.length,
      input.now
    )
    const mark = db.prepare(
      "UPDATE records SET state = 'batched', batch_id = ? WHERE record_id = ? AND state = 'pending'"
    )
    for (const record of taken) {
      mark.run(batchId, record.record_id)
    }
    // Records that did not fit were already waiting: their window has elapsed.
    const left = rows.length - taken.length
    db.prepare(
      `UPDATE routes SET next_batch_seq = ?, window_started_at = ${left > 0 ? 'window_started_at' : 'NULL'},
        updated_at = ? WHERE route_id = ?`
    ).run(batchSeq + 1, input.now, route.route_id)
    return readBatch(db, batchId)
  })
}

/** Saves the operation id of the next attempt before the chat is called. */
export function beginAttempt(
  db: ExternalInboxDb,
  batchId: string,
  attempt: { operationId: string; fence: number }
): BatchRow {
  db.prepare(
    "UPDATE batches SET attempt = attempt + 1, operation_id = ?, fence = ?, state = 'sealed', reason = NULL, next_attempt_at = NULL WHERE batch_id = ?"
  ).run(attempt.operationId, attempt.fence, batchId)
  return readBatch(db, batchId)!
}

export function markAdmitted(
  db: ExternalInboxDb,
  batchId: string,
  input: { queued: boolean; commandFp: string | null; now: number }
): void {
  db.prepare(
    "UPDATE batches SET state = 'admitted', reason = NULL, command_fp = COALESCE(?, command_fp), turn_state = ?, admitted_at = ? WHERE batch_id = ?"
  ).run(input.commandFp, input.queued ? 'queued' : 'submitted', input.now, batchId)
}

/** Refused before admission: kept as sealed, retried after a backoff under a new operation id. */
export function markRefused(
  db: ExternalInboxDb,
  batchId: string,
  reason: string,
  retryAt: number
): void {
  db.prepare(
    "UPDATE batches SET state = 'refused', reason = ?, next_attempt_at = ? WHERE batch_id = ?"
  ).run(reason, retryAt, batchId)
}

export function markUnknown(
  db: ExternalInboxDb,
  batchId: string,
  reason: string,
  retryAt: number
): void {
  db.prepare(
    "UPDATE batches SET state = 'unknown', reason = ?, next_attempt_at = ? WHERE batch_id = ?"
  ).run(reason, retryAt, batchId)
}

/** Its chat changed before the batch was admitted: the batch is kept as evidence, its records are
 *  fenced (an owner's rebind with carry may send them again in a new batch). */
export function markFencedBeforeAdmission(
  db: ExternalInboxDb,
  batchId: string,
  reason: string
): void {
  inTransaction(db, () => {
    db.prepare("UPDATE batches SET state = 'fenced', reason = ? WHERE batch_id = ?").run(
      reason,
      batchId
    )
    db.prepare("UPDATE records SET state = 'fenced', reason = ? WHERE batch_id = ?").run(
      reason,
      batchId
    )
  })
}

/** An unsent batch whose context was replaced (same chat): kept as evidence, its records queued
 *  again in their order, so the next seal renders them for the context as it is. */
export function releaseBatchRecords(db: ExternalInboxDb, batchId: string, reason: string): void {
  inTransaction(db, () => {
    const batch = readBatch(db, batchId)
    // Their window already ran: it restarts from the first of them, not from now.
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const first = db
      .prepare("SELECT MIN(accepted_at) AS t FROM records WHERE batch_id = ? AND state = 'batched'")
      .get(batchId) as { t: number | null }
    db.prepare("UPDATE batches SET state = 'fenced', reason = ? WHERE batch_id = ?").run(
      reason,
      batchId
    )
    db.prepare(
      "UPDATE records SET state = 'pending', batch_id = NULL WHERE batch_id = ? AND state = 'batched'"
    ).run(batchId)
    if (batch && first.t !== null) {
      db.prepare(
        'UPDATE routes SET window_started_at = MIN(COALESCE(window_started_at, ?), ?) WHERE route_id = ?'
      ).run(first.t, first.t, batch.route_id)
    }
  })
}

export function markTurn(
  db: ExternalInboxDb,
  batchId: string,
  turn: { state: BatchTurnState; outcome?: string; reason?: string | null }
): void {
  db.prepare(
    'UPDATE batches SET turn_state = ?, turn_outcome = ?, reason = ? WHERE batch_id = ?'
  ).run(turn.state, turn.outcome ?? null, turn.reason ?? null, batchId)
}

export function routesWithWork(db: ExternalInboxDb): RouteRow[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  return db
    .prepare(
      `SELECT * FROM routes WHERE state <> 'removed' AND (
         window_started_at IS NOT NULL
         OR EXISTS (SELECT 1 FROM records r WHERE r.route_id = routes.route_id AND r.state = 'pending')
         OR EXISTS (SELECT 1 FROM batches b WHERE b.route_id = routes.route_id AND (
           b.state IN ('sealed', 'unknown', 'refused')
           OR (b.state = 'admitted' AND COALESCE(b.turn_state, '') NOT IN ('turn_finished', 'fenced', 'returned', 'unproven')))))`
    )
    .all() as RouteRow[]
}

/** Drops the text of records whose turn finished long ago; ids, fingerprints and observations stay. */
export function pruneFinishedBodies(db: ExternalInboxDb, now: number, retentionMs: number): number {
  db.prepare(
    `UPDATE batches SET prompt = '' WHERE state = 'admitted' AND turn_state = 'turn_finished' AND admitted_at < ?`
  ).run(now - retentionMs)
  return Number(
    db
      .prepare(
        `UPDATE records SET text = NULL, body_pruned_at = ? WHERE text IS NOT NULL AND state = 'batched'
         AND batch_id IN (SELECT batch_id FROM batches WHERE state = 'admitted' AND turn_state = 'turn_finished' AND admitted_at < ?)`
      )
      .run(now, now - retentionMs).changes
  )
}
