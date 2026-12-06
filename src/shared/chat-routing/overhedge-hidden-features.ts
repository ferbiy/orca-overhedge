// Overhedge: fork features hidden since 1.4.291, returning on a fork-owned grant table.
//
// Server -> Mac chat mail ('overhedge:chats') and the hub relay ('hub-relay:<B>') kept their grants
// in upstream's per-bot paired-server allowance store. Upstream 1.4.291 (#57091) removed that store's
// API and replaced it with one per-server switch, so both are hidden until they come back on a
// table of their own with the same narrow scope (decisions/port-291/analysis.md, option (a)).
// While hidden: their RPCs are not registered (callers see `method_not_found`, as on an old build),
// the Cmd+J entry is gone, every grant check answers "not allowed" and nothing is written.
// See OVERHEDGE.md, "Server -> Mac chat delivery" and "Chat send limits and hub relay".

export const SERVER_CHAT_MAIL_HIDDEN = true
export const HUB_RELAY_HIDDEN = true
