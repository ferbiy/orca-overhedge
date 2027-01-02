// Overhedge: the answer of `accounts.claudeChatAccounts`, the read the chat header's Account pill
// and the usage-limit row's "Move this chat to" menu use. See OVERHEDGE.md, "Account pill".

export type ClaudeChatAccountSource = 'pin' | 'coordinator' | 'global'

export type ClaudeChatAccountsAccount = {
  id: string
  /** The account's sign-in label (its email, else its id); the renderer prefers the user's name. */
  label: string
  /** The first characters of the id, which tell same-email accounts apart. */
  shortId: string
}

export type ClaudeChatAccountsChat = {
  chatId: string
  /** The account the chat's next message runs under; null is the System default login (or, for
   *  an unpinned terminal pane, not known). */
  accountId: string | null
  source: ClaudeChatAccountSource
  /** The chat's own pin names an account this host no longer has. */
  stalePinId?: string
  /** The managed account its running Claude was started with; null when it runs on System
   *  default; absent when no Claude runs for it now (or Orca cannot tell). */
  runningAccountId?: string | null
  /** Chats this one dispatched as an orchestration coordinator; absent when none. */
  workers?: number
}

export type ClaudeChatAccountsResult = {
  accounts: ClaudeChatAccountsAccount[]
  /** Only the requested ids that are Claude chats on this host, in request order. */
  chats: ClaudeChatAccountsChat[]
}

export const CLAUDE_CHAT_ACCOUNT_SHORT_ID_LENGTH = 8
