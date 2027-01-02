// Overhedge: the read behind `accounts.claudeChatAccounts`: which account each chat runs under, why,
// and whether its running Claude still uses another one. See OVERHEDGE.md, "Account pill".
import {
  CLAUDE_CHAT_ACCOUNT_SHORT_ID_LENGTH,
  type ClaudeChatAccountsChat,
  type ClaudeChatAccountsResult
} from '#shared/claude-accounts/claude-chat-accounts-view'
import {
  claudeAccountLabel,
  pinnedClaudeAccountForTerminal,
  readClaudeChatPin,
  terminalChatPinKey
} from './claude-chat-account-pins'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'
import {
  claudeChatAccount,
  workersOfCoordinator,
  type ClaudeChatAccountDeps,
  type ClaudeChatRecordLike
} from './claude-chat-account-commands'
import { TERMINAL_PREFIX } from './claude-chat-account-orchestration'
import { isRecord } from '#shared/validation/record'

/** The account the chat's running Claude was launched with: an id (managed), null (System
 *  default) or undefined (none running, or a record Orca cannot read). */
export function runningClaudeAccountId(
  record: ClaudeChatRecordLike,
  coveredBySystemDefault: (accountId: string) => boolean,
  effectiveAccountId: string | null
): string | null | undefined {
  const acquired = record.acquiredAccount
  const recipe = isRecord(acquired) ? acquired.recipe : undefined
  if (!isRecord(recipe)) {
    return undefined
  }
  if (recipe.route === 'managed') {
    return typeof recipe.accountId === 'string' ? recipe.accountId : undefined
  }
  if (recipe.route !== 'system') {
    return undefined
  }
  // A pin to an account whose login System default holds launches through System default.
  return effectiveAccountId !== null && safely(() => coveredBySystemDefault(effectiveAccountId))
    ? effectiveAccountId
    : null
}

function safely(read: () => boolean): boolean {
  try {
    return read()
  } catch {
    return false
  }
}

function workerCount(deps: ClaudeChatAccountDeps, chatId: string): number {
  try {
    return workersOfCoordinator(deps.orchestrationDb(), chatId).length
  } catch {
    return 0
  }
}

function withWorkers(entry: ClaudeChatAccountsChat, workers: number): ClaudeChatAccountsChat {
  return workers > 0 ? { ...entry, workers } : entry
}

function terminalEntry(deps: ClaudeChatAccountDeps, chatId: string): ClaudeChatAccountsChat | null {
  const paneKey = chatId.slice(TERMINAL_PREFIX.length)
  const running = deps.terminals?.().some((pane) => pane.paneKey === paneKey)
  if (!paneKey || !running) {
    return null
  }
  const pinned = pinnedClaudeAccountForTerminal(deps.router, paneKey)
  const raw = claudeChatAccountPinsFor(deps.router).get(terminalChatPinKey(paneKey))
  const known = deps.router.savedAccounts().some((account) => account.id === raw)
  // An unpinned pane followed the selection at its launch, which Orca does not record: unknown.
  const entry: ClaudeChatAccountsChat = pinned
    ? { chatId, accountId: pinned.accountId, source: pinned.source }
    : { chatId, accountId: null, source: 'global' }
  return withWorkers(
    raw && !known ? { ...entry, stalePinId: raw } : entry,
    workerCount(deps, chatId)
  )
}

function chatEntry(
  deps: ClaudeChatAccountDeps,
  record: ClaudeChatRecordLike,
  chatId: string
): ClaudeChatAccountsChat {
  const accounts = deps.router.savedAccounts()
  const current = claudeChatAccount(deps, record)
  const raw = readClaudeChatPin(claudeChatAccountPinsFor(deps.router), record.sessionId)
  const entry: ClaudeChatAccountsChat = {
    chatId,
    accountId: current.accountId,
    source: current.source
  }
  if (raw && !accounts.some((account) => account.id === raw)) {
    entry.stalePinId = raw
  }
  const running = runningClaudeAccountId(
    record,
    (id) => deps.router.coveredBySystemDefault(id),
    current.accountId
  )
  if (running !== undefined) {
    entry.runningAccountId = running
  }
  return withWorkers(entry, workerCount(deps, record.sessionId))
}

/** One entry per requested Claude chat (chat UI by Orca session id, terminal panes by
 *  `terminal:<paneKey>`); ids that are not Claude chats on this host are left out. */
export function claudeChatAccountsView(
  deps: ClaudeChatAccountDeps,
  chatIds: readonly string[]
): ClaudeChatAccountsResult {
  const accounts = deps.router.savedAccounts().map((account) => ({
    id: account.id,
    label: claudeAccountLabel(account),
    shortId: account.id.slice(0, CLAUDE_CHAT_ACCOUNT_SHORT_ID_LENGTH)
  }))
  if (accounts.length === 0) {
    return { accounts, chats: [] }
  }
  const records = new Map(
    deps
      .records()
      .filter((record) => record.provider === 'claude')
      .map((record) => [record.sessionId, record])
  )
  const chats: ClaudeChatAccountsChat[] = []
  for (const chatId of new Set(chatIds)) {
    const record = records.get(chatId)
    const entry = chatId.startsWith(TERMINAL_PREFIX)
      ? terminalEntry(deps, chatId)
      : record
        ? chatEntry(deps, record, chatId)
        : null
    if (entry) {
      chats.push(entry)
    }
  }
  return { accounts, chats }
}
