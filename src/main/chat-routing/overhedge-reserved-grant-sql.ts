// Overhedge: keeps the fork's reserved grant ids out of upstream's one-time migration of per-bot
// allowances into per-server switches (paired-server-access-migration.ts, 1.4.291).
//
// Server -> Mac chat mail ('overhedge:chats') and the hub relay ('hub-relay:<B>') kept narrow
// grants in that table, and their held relays in `paired_server_asks`. Upstream's migration turns
// any `always = 1` row into "agents on that server may message every bot here" and admits the
// server's held cards. A fork row must never widen like that, so both statements skip these ids.
// Literals, not imports: this runs while the database opens. A test pins them to the constants.

export const OVERHEDGE_CHAT_GRANT_ID_SQL = 'overhedge:chats'
export const OVERHEDGE_HUB_RELAY_PREFIX_SQL = 'hub-relay:'

/** ` AND <bot_id> is none of ours`, for a WHERE clause on a table with a `bot_id` column. */
export function notOverhedgeGrant(alias?: string): string {
  const column = alias ? `${alias}.bot_id` : 'bot_id'
  return ` AND ${column} <> '${OVERHEDGE_CHAT_GRANT_ID_SQL}' AND ${column} NOT LIKE '${OVERHEDGE_HUB_RELAY_PREFIX_SQL}%'`
}
