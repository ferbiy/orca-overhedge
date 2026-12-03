// Overhedge: the structured `plan` of `accounts.migrateClaudeChats`, one row per chat, beside its
// text `lines`, so the "Move chats to account" dialog shows rows instead of parsing text. See
// OVERHEDGE.md, "Move chats to account dialog".

export const MIGRATE_CLAUDE_CHATS_METHOD = 'accounts.migrateClaudeChats'

/** An account as a plan row names it; a null `accountId` on `to` means "Follow host default". */
export type ClaudeMigrationPlanAccount = {
  accountId: string | null
  label: string
  /** Why the chat uses `from` now: its own pin, its coordinator's, the host's selection, or not
   *  known (an unpinned terminal: its account was chosen at launch and Orca does not record it). */
  source?: 'pin' | 'coordinator' | 'global' | 'unknown'
}

/** What a move does to the running Claude: nothing (already there), the host switches it by itself
 *  (a UI chat at its next message, a terminal restarted in place when idle), or the user restarts
 *  a terminal with `manualCommand`. */
export type ClaudeMigrationRestart = 'none' | 'auto' | 'manual'

/** `ready`/`unchanged` in a dry run; `moved`, `unchanged`, `failed` after one; `skipped` when the
 *  id is no Claude chat on this host. */
export type ClaudeMigrationRowStatus = 'ready' | 'unchanged' | 'moved' | 'skipped' | 'failed'

export type ClaudeMigrationPlanRow = {
  chatId: string
  /** The name the user gave the chat (`/rename` or an Orca rename); never made up. */
  title?: string
  /** Orca's title for the chat when the user gave it no name; shown dimmed. */
  orcaTitle?: string
  role: 'chat' | 'coordinator' | 'worker'
  kind: 'chat' | 'terminal'
  /** A worker's coordinator, when Orca knows it. */
  coordinatorId?: string
  workspaceId?: string
  workspaceName?: string
  from: ClaudeMigrationPlanAccount
  to: ClaudeMigrationPlanAccount
  restart: ClaudeMigrationRestart
  /** False for a related chat the request did not select (a coordinator's worker): listed so a
   *  client can offer it, never changed. */
  included: boolean
  status: ClaudeMigrationRowStatus
  /** A worker with no pin of its own that follows its coordinator's: it changes with it. */
  followsCoordinator?: true
  /** Why, in words: a refusal, a failure, or how a terminal restart went. */
  detail?: string
  /** The shell line that resumes a terminal chat on the target account. */
  manualCommand?: string
}

export type ClaudeMigrationAccountChoice = { id: string; label: string; selected: boolean }

export type MigrateClaudeChatsResult = {
  ok: boolean
  lines: string[]
  moved: string[]
  /** Absent from hosts that predate it; a client then treats the method as missing. */
  plan?: ClaudeMigrationPlanRow[]
  /** The host's managed Claude accounts. */
  accounts?: ClaudeMigrationAccountChoice[]
}

export type MigrateClaudeChatsParams = {
  to?: string
  unpin?: boolean
  chatIds?: string[]
  withWorkersOf?: string[]
  allOn?: string
  /** Every Claude chat and terminal in these workspaces (worktree ids) on this host. */
  inWorkspaces?: string[]
  dryRun?: boolean
  restart?: boolean
  yes?: boolean
  timeoutSeconds?: number
}
