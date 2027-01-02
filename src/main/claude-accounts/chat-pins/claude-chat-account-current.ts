// Overhedge: what a Claude chat or terminal pane runs under now (its pin, its coordinator's, or the
// host's selection), for the account commands and the Move dialog's plan rows.
import type { ClaudeManagedAccount } from '#shared/agent-accounts/managed-account-types'
import {
  pinnedClaudeAccountForChat,
  pinnedClaudeAccountForTerminal
} from './claude-chat-account-pins'
import type { ClaudeChatDirectory, ClaudeCurrentAccount } from './claude-chat-account-plan'
import type { ClaudeProfileRouter } from '../profiles/routing/claude-profile-router'
import type { OrchestrationDbLike } from './claude-chat-account-orchestration'
import { isRecord } from '#shared/validation/record'

export type ClaudeChatRecordLike = {
  sessionId: string
  provider: string
  acquiredAccount?: unknown
}

export type ClaudeTerminalChat = { paneKey: string; claudeSessionId: string | null }

export type ClaudeChatAccountDeps = {
  router: Pick<
    ClaudeProfileRouter,
    'pointerPath' | 'coveredBySystemDefault' | 'accountHome' | 'systemDefaultHome'
  > & {
    savedAccounts(): readonly ClaudeManagedAccount[]
    selectedProfile(): { accountId: string } | null
  }
  records: () => readonly ClaudeChatRecordLike[]
  /** Terminal panes running Claude, from agent-status hooks; `terminal:<paneKey>` chat ids. */
  terminals?: () => readonly ClaudeTerminalChat[]
  orchestrationDb: () => OrchestrationDbLike
  /** Whether the store still has (or cannot read) this chat; enables pruning pins of deleted chats. */
  chatExists?: (orcaSessionId: string) => boolean
  /** Where each chat lives and what it is called; feeds the structured `plan` and `inWorkspaces`. */
  directory?: ClaudeChatDirectory
}

export function acquiredManagedAccountId(record: ClaudeChatRecordLike): string | null {
  const acquired = record.acquiredAccount
  const recipe = isRecord(acquired) ? acquired.recipe : undefined
  return isRecord(recipe) && recipe.route === 'managed' && typeof recipe.accountId === 'string'
    ? recipe.accountId
    : null
}

/** The account a chat runs (or will next run) under, and why. */
export function claudeChatAccount(
  deps: ClaudeChatAccountDeps,
  record: ClaudeChatRecordLike
): { accountId: string | null; source: 'pin' | 'coordinator' | 'global' } {
  const pin = pinnedClaudeAccountForChat(deps.router, record.sessionId)
  if (pin) {
    return pin
  }
  return { accountId: deps.router.selectedProfile()?.accountId ?? null, source: 'global' }
}

/** The account a terminal pane's Claude was launched under, as far as Orca knows: its own pin,
 *  else its coordinator's. An unpinned pane followed the global selection *at its launch*, which
 *  Orca does not record, so its account is unknown (null); never the selection now. */
export function terminalPaneAccount(deps: ClaudeChatAccountDeps, paneKey: string): string | null {
  return pinnedClaudeAccountForTerminal(deps.router, paneKey)?.accountId ?? null
}

/** The account a chat is on now, for a plan row: a chat's pin, its coordinator's, or the host's
 *  selection (its launch account when Orca recorded one); a terminal's pin, else not known. */
export function currentOf(
  deps: ClaudeChatAccountDeps,
  record: ClaudeChatRecordLike | undefined,
  pane: ClaudeTerminalChat | undefined
): ClaudeCurrentAccount {
  if (record) {
    const current = claudeChatAccount(deps, record)
    return current.source === 'global'
      ? { accountId: acquiredManagedAccountId(record) ?? current.accountId, source: 'global' }
      : current
  }
  const pinned = pane ? pinnedClaudeAccountForTerminal(deps.router, pane.paneKey) : null
  return pinned ?? { accountId: null, source: 'unknown' }
}
