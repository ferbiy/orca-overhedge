// Overhedge: the fork's own tables for Server -> Mac chat mail and the hub relay, and the one-line
// slots upstream's paired-server store takes them in (paired-server-asks-store.ts). See OVERHEDGE.md,
// "Server -> Mac chat delivery" and "Chat send limits and hub relay".
//
// Upstream 1.4.291 (#57091) replaced the per-bot allowance rows these grants lived in with one switch
// per server ("agents on X may message every bot here"). Our grants keep their narrow scope here:
// - `overhedge_chat_grants`: kind 'chats' = "chats on server X may message the chats here" (target
//   ''); kind 'relay' = "server X may relay to server <target> through this computer". `allowed = 0`
//   once a person turned it off. Keyed by the server's host key, as upstream keys its switch;
//   `environment_id` is the pairing it was given under.
// - `overhedge_hub_relay_cards`: a relay from X to <target> waiting for a person's answer on our
//   own card, never in `paired_server_asks` (whose 'card' rows are upstream's per-server prompt).
// Both are routed tables: they go with the pairing (`forgetServerRoute`) and a pairing gone from the
// store is retired with them, as upstream's own rows are. Every grant row keeps the pull loop of its
// server running (as the old allowance rows did), so the server hears a change within a pull.

export const OVERHEDGE_CHAT_GRANTS_TABLE = 'overhedge_chat_grants'
export const OVERHEDGE_HUB_RELAY_CARDS_TABLE = 'overhedge_hub_relay_cards'

export const OVERHEDGE_CHAT_GRANTS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS overhedge_chat_grants (
  server_key             TEXT NOT NULL,
  kind                   TEXT NOT NULL CHECK(kind IN ('chats', 'relay')),
  target_environment_id  TEXT NOT NULL DEFAULT '',
  environment_id         TEXT NOT NULL,
  allowed                INTEGER NOT NULL DEFAULT 1,
  updated_at             TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (server_key, kind, target_environment_id)
);
CREATE INDEX IF NOT EXISTS idx_overhedge_chat_grants_environment
  ON overhedge_chat_grants(environment_id);
CREATE TABLE IF NOT EXISTS overhedge_hub_relay_cards (
  message_id             TEXT PRIMARY KEY,
  conversation_id        TEXT NOT NULL,
  server_key             TEXT NOT NULL,
  environment_id         TEXT NOT NULL,
  root_session           TEXT NOT NULL,
  target_environment_id  TEXT NOT NULL,
  payload                TEXT NOT NULL,
  created_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_overhedge_hub_relay_cards_environment
  ON overhedge_hub_relay_cards(environment_id);
`

/** Tables whose rows go with their pairing, spread into upstream's `ROUTED_TABLES`. */
export const OVERHEDGE_ROUTED_TABLES = [
  OVERHEDGE_CHAT_GRANTS_TABLE,
  OVERHEDGE_HUB_RELAY_CARDS_TABLE
] as const

/** Appended to upstream's `PAIRED_SERVER_ASK_ENVIRONMENTS_SQL`: servers a grant was given for. */
export const OVERHEDGE_GRANT_ENVIRONMENTS_SQL = `
UNION SELECT environment_id FROM overhedge_chat_grants`

/** Appended to the first arm of upstream's `PAIRED_SERVER_ASK_WANTS_SQL` (`?1` = environment). */
export const OVERHEDGE_GRANT_WANTS_SQL = `
UNION ALL
SELECT 1 FROM overhedge_chat_grants WHERE environment_id = ?1`

/** The four slots, under one name so upstream's store takes them in with one import line. */
export const OVERHEDGE_STORE_SLOTS = {
  schema: OVERHEDGE_CHAT_GRANTS_SCHEMA_SQL,
  routedTables: OVERHEDGE_ROUTED_TABLES,
  environments: OVERHEDGE_GRANT_ENVIRONMENTS_SQL,
  wants: OVERHEDGE_GRANT_WANTS_SQL
} as const
