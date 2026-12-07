// Overhedge: where each external inbox record stands, by receipt or by the helper's own external
// ids (a lost response loses nothing). States map to the chat's own evidence only; acceptance is
// never "processed". See OVERHEDGE.md, "External inbox".
import type {
  ExternalInboxRecordState,
  ExternalInboxRecordStatus,
  ExternalInboxStatusResult
} from '../../../shared/chat-routing/external-inbox-contract'
import type { ExternalInboxDb } from './external-inbox-db'
import { readBatch, type BatchRow } from './external-inbox-batches'
import type { RouteRow } from './external-inbox-routes'
import type { RouteWait } from './external-inbox-delivery'
import type { ExternalInboxChatPort } from './external-inbox-chat-port'
import { FINAL_TURN_STATES, refreshOne } from './external-inbox-turns'

type RecordRow = {
  record_id: string
  route_id: string
  generation: number
  seq: number
  message_version_id: string
  state: 'pending' | 'batched' | 'fenced'
  reason: string | null
  batch_id: string | null
  body_pruned_at: number | null
}

function batchState(batch: BatchRow): {
  state: ExternalInboxRecordState
  reason?: string
  outcome?: string
} {
  switch (batch.state) {
    case 'sealed':
      return { state: 'accepted_pending', reason: 'sealed' }
    case 'refused':
      return { state: 'refused', reason: batch.reason ?? 'refused' }
    case 'unknown':
      return { state: 'outcome_unknown', reason: batch.reason ?? 'unknown' }
    case 'fenced':
      return { state: 'fenced', reason: batch.reason ?? 'fenced' }
    case 'admitted':
      break
  }
  const reason = batch.reason ?? undefined
  switch (batch.turn_state) {
    case 'queued':
      return { state: 'submitted', reason: 'queued_behind_turn' }
    case null:
    case 'submitted':
      return { state: 'submitted' }
    case 'turn_started':
      return { state: 'turn_started', ...(reason ? { reason } : {}) }
    case 'turn_finished':
      return {
        state: 'turn_finished',
        ...(reason ? { reason } : {}),
        ...(batch.turn_outcome ? { outcome: batch.turn_outcome } : {})
      }
    case 'fenced':
      return { state: 'fenced', reason: reason ?? 'context_replaced' }
    case 'returned':
      return { state: 'refused', reason: reason ?? 'returned_before_turn' }
    case 'unproven':
      return { state: 'outcome_unknown', reason: reason ?? 'unproven' }
  }
}

function pendingState(route: RouteRow, record: RecordRow, wait: RouteWait | undefined) {
  if (record.generation < route.generation) {
    return { state: 'fenced' as const, reason: 'older_generation' }
  }
  if (route.state !== 'active') {
    return { state: 'fenced' as const, reason: route.reason ?? route.state }
  }
  if (wait?.kind === 'held') {
    return { state: 'held' as const, reason: wait.reason }
  }
  return { state: 'accepted_pending' as const, reason: wait?.reason ?? 'window' }
}

/** Status of the records a receipt or a list of external ids names, on one route. */
export async function readExternalInboxStatus(
  db: ExternalInboxDb,
  input: {
    route: RouteRow
    source: string
    receiptId?: string
    externalIds?: readonly string[]
    wait: RouteWait | undefined
    port: ExternalInboxChatPort | null
  }
): Promise<ExternalInboxStatusResult> {
  const { route } = input
  const ids = new Map<string, string[]>()
  const unknown: string[] = []
  const byExternal = db.prepare(
    'SELECT record_id FROM observations WHERE principal = ? AND source = ? AND route_id = ? AND external_id = ?'
  )
  if (input.receiptId) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const receipt = db
      .prepare('SELECT result_json FROM receipts WHERE receipt_id = ? AND route_id = ?')
      .get(input.receiptId, route.route_id) as { result_json: string } | undefined
    const parsed = receipt
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the inbox wrote this JSON itself, from this type, in the same file.
      ? (JSON.parse(receipt.result_json) as { records?: { record_id: string }[] })
      : null
    for (const entry of parsed?.records ?? []) {
      ids.set(entry.record_id, [])
    }
  }
  for (const externalId of input.externalIds ?? []) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const row = byExternal.get(route.principal, input.source, route.route_id, externalId) as
      | { record_id: string }
      | undefined
    if (row) {
      ids.set(row.record_id, [])
    } else {
      unknown.push(externalId)
    }
  }
  const records: ExternalInboxRecordStatus[] = []
  const refreshed = new Set<string>()
  for (const recordId of ids.keys()) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const record = db.prepare('SELECT * FROM records WHERE record_id = ?').get(recordId) as
      | RecordRow
      | undefined
    if (!record) {
      continue
    }
    let batch = record.batch_id ? readBatch(db, record.batch_id) : null
    if (
      batch &&
      input.port &&
      batch.state === 'admitted' &&
      !FINAL_TURN_STATES.includes(batch.turn_state ?? 'submitted') &&
      !refreshed.has(batch.batch_id)
    ) {
      refreshed.add(batch.batch_id)
      await refreshOne(db, input.port, batch)
      batch = readBatch(db, batch.batch_id)
    }
    const shown =
      record.state === 'fenced'
        ? { state: 'fenced' as const, reason: record.reason ?? 'fenced' }
        : record.state === 'pending' || !batch
          ? pendingState(route, record, input.wait)
          : batchState(batch)
    const externalIds = (
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
      db
        .prepare(
          'SELECT external_id FROM observations WHERE record_id = ? ORDER BY observed_at, external_id'
        )
        .all(recordId) as { external_id: string }[]
    ).map((row) => row.external_id)
    records.push({
      record_id: record.record_id,
      external_ids: externalIds,
      message_version_id: record.message_version_id,
      seq: Number(record.seq),
      route_id: record.route_id,
      target_generation: Number(record.generation),
      state: shown.state,
      ...(shown.reason ? { reason: shown.reason } : {}),
      ...(batch ? { batch_id: batch.batch_id, batch_seq: Number(batch.batch_seq) } : {}),
      ...('outcome' in shown && shown.outcome ? { turn_outcome: shown.outcome } : {}),
      ...(record.body_pruned_at !== null ? { body_pruned: true as const } : {})
    })
  }
  records.sort((a, b) => a.seq - b.seq)
  return {
    route_id: route.route_id,
    route_generation: route.generation,
    route_state: route.state,
    ...(route.reason ? { route_reason: route.reason } : {}),
    ...(input.receiptId ? { receipt_id: input.receiptId } : {}),
    records,
    unknown_external_ids: unknown
  }
}
