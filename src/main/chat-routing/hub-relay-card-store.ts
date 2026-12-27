// Overhedge: the rows of the hub relay's own cards (overhedge_hub_relay_cards, see
// overhedge-chat-grants-sql.ts). The import holds them; hub-relay-cards.ts answers them.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'

export type HubRelayCardRow = {
  message_id: string
  conversation_id: string
  server_key: string
  environment_id: string
  root_session: string
  target_environment_id: string
  payload: string
  created_at: string
}

function readRow(row: Record<string, unknown> | undefined): HubRelayCardRow | undefined {
  return row
    ? {
        message_id: String(row.message_id),
        conversation_id: String(row.conversation_id),
        server_key: String(row.server_key),
        environment_id: String(row.environment_id),
        root_session: String(row.root_session),
        target_environment_id: String(row.target_environment_id),
        payload: String(row.payload),
        created_at: String(row.created_at)
      }
    : undefined
}

/** Inserts a card once; a replayed pull finds it and changes nothing. */
export function holdHubRelayCard(
  db: OrchestrationDb,
  row: Omit<HubRelayCardRow, 'created_at'>
): void {
  db.db
    .prepare(
      `INSERT OR IGNORE INTO overhedge_hub_relay_cards (
         message_id, conversation_id, server_key, environment_id, root_session,
         target_environment_id, payload
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      row.message_id,
      row.conversation_id,
      row.server_key,
      row.environment_id,
      row.root_session,
      row.target_environment_id,
      row.payload
    )
}

export function getHubRelayCard(
  db: OrchestrationDb,
  messageId: string
): HubRelayCardRow | undefined {
  return readRow(
    db.db.prepare('SELECT * FROM overhedge_hub_relay_cards WHERE message_id = ?').get(messageId)
  )
}

export function listHubRelayCards(db: OrchestrationDb): HubRelayCardRow[] {
  return db.db
    .prepare('SELECT * FROM overhedge_hub_relay_cards ORDER BY created_at, rowid')
    .all()
    .flatMap((row) => readRow(row) ?? [])
}

export function dropHubRelayCard(db: OrchestrationDb, messageId: string): boolean {
  return (
    db.db.prepare('DELETE FROM overhedge_hub_relay_cards WHERE message_id = ?').run(messageId)
      .changes > 0
  )
}
