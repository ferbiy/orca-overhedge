// Overhedge: an admitted external inbox batch's turn, read the way `orca agent wait` judges a send
// (the chat's own journal, under the batch's operation id). See OVERHEDGE.md, "External inbox".
import type { AgentWaitVerdict } from '../../../shared/agent-conversations/agent-conversation-contracts'
import type { ExternalInboxDb } from './external-inbox-db'
import { markTurn, type BatchRow, type BatchTurnState } from './external-inbox-batches'
import type { ExternalInboxChatPort } from './external-inbox-chat-port'

/** Turn states after which nothing more is read for a batch. */
export const FINAL_TURN_STATES: readonly BatchTurnState[] = [
  'turn_finished',
  'fenced',
  'returned',
  'unproven'
]

// Reasons that will not change on a later read.
const FINAL_UNPROVEN = new Set([
  'removed',
  'edited',
  'superseded',
  'shared_unattributed',
  'unattributed',
  'session_gone',
  'admission_missing',
  'admission_mismatch',
  'admission_unreadable'
])

/** The batch's turn state for a verdict; null leaves it as it was (an unread journal). */
export function turnOfVerdict(
  verdict: AgentWaitVerdict
): { state: BatchTurnState; outcome?: string; reason?: string } | null {
  switch (verdict.status) {
    case 'timed_out':
      return verdict.stage === 'queued'
        ? { state: 'queued' }
        : verdict.stage === 'submitted'
          ? { state: 'submitted' }
          : {
              state: 'turn_started',
              ...(verdict.blockedOn ? { reason: `waiting_for_${verdict.blockedOn}` } : {})
            }
    case 'done':
      return {
        state: 'turn_finished',
        outcome: verdict.outcome,
        ...(verdict.turn === 'shared' ? { reason: 'shared_turn' } : {})
      }
    case 'fenced':
      return { state: 'fenced', reason: verdict.reason }
    case 'refused':
      return { state: 'returned', reason: verdict.reason }
    case 'unproven':
      return FINAL_UNPROVEN.has(verdict.reason)
        ? { state: 'unproven', reason: verdict.reason }
        : null
  }
}

/** Only an admitted batch the chat has not started yet keeps the next one back. */
export function turnBlocksNextBatch(batch: BatchRow): boolean {
  return batch.turn_state === 'queued' || batch.turn_state === 'submitted'
}

/** Re-reads the route's admitted, unfinished batches; answers the latest of them, if any. */
export async function refreshBatchTurn(
  db: ExternalInboxDb,
  port: ExternalInboxChatPort,
  routeId: string
): Promise<BatchRow | null> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const rows = db
    .prepare(
      `SELECT * FROM batches WHERE route_id = ? AND state = 'admitted'
       AND COALESCE(turn_state, '') NOT IN ('turn_finished', 'fenced', 'returned', 'unproven')
       ORDER BY batch_seq`
    )
    .all(routeId) as BatchRow[]
  for (const batch of rows) {
    await refreshOne(db, port, batch)
  }
  const latest = rows.at(-1)
  return latest
    ? // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
      ((db.prepare('SELECT * FROM batches WHERE batch_id = ?').get(latest.batch_id) as
        | BatchRow
        | undefined) ?? null)
    : null
}

export async function refreshOne(
  db: ExternalInboxDb,
  port: ExternalInboxChatPort,
  batch: BatchRow
): Promise<void> {
  if (!batch.operation_id) {
    return
  }
  const verdict = await port
    .verdict({
      sessionId: batch.session_id,
      epoch: batch.epoch,
      operationId: batch.operation_id,
      fence: batch.fence ?? 0,
      prompt: batch.prompt,
      routeId: batch.route_id,
      batchId: batch.batch_id,
      commandFp: batch.command_fp
    })
    .catch(() => null)
  const turn = verdict ? turnOfVerdict(verdict) : null
  if (turn) {
    markTurn(db, batch.batch_id, turn)
  }
}
