// Overhedge: switches to hide Server -> Mac chat mail ('overhedge:chats') and the hub relay
// ('hub-relay:<B>') again.
//
// Hidden in build 60 (1.4.291): upstream #57091 removed the per-bot paired-server allowance store
// their grants lived in. Back since: the grants live in the fork's own table
// (src/main/chat-routing/overhedge-chat-grants-sql.ts, decisions/port-291/analysis.md option (a)).
// Set a flag to true to hide that feature as on build 60: its RPCs are not registered (callers see
// `method_not_found`, as on an old build) and, for chat mail, the Cmd+J entry is gone. To also stop
// every grant check, plug `HIDDEN_STORE` in overhedge-grants.ts.
// See OVERHEDGE.md, "Server -> Mac chat delivery" and "Chat send limits and hub relay".

export const SERVER_CHAT_MAIL_HIDDEN = false
export const HUB_RELAY_HIDDEN = false
