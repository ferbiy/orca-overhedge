// Overhedge: the pure words and states of the chat header's Account pill and the usage-limit row's
// "Move this chat to" menu. See OVERHEDGE.md, "Account pill".
import type {
  ClaudeChatAccountsAccount,
  ClaudeChatAccountsChat,
  ClaudeChatAccountSource
} from '../../../../../shared/claude-accounts/claude-chat-accounts-view'
import type { Translate } from '@/i18n/use-translate'

/** A host account as the menus show it: the RPC's entry plus the name the user gave it, if any. */
export type ClaudeChatAccountOption = ClaudeChatAccountsAccount & { displayName?: string }

const SYSTEM_DEFAULT = 'System default'

/** The user's name for the account, else its full sign-in label. */
export function claudeAccountFullName(account: ClaudeChatAccountOption): string {
  return account.displayName?.trim() || account.label
}

/** A short alias for a 24px pill: the user's name, else the part of the email before `@`. */
export function claudeAccountShortName(account: ClaudeChatAccountOption): string {
  const name = account.displayName?.trim()
  if (name) {
    return name
  }
  const at = account.label.indexOf('@')
  return at > 0 ? account.label.slice(0, at) : account.label
}

/** Second line of a menu row: what tells two rows apart without showing ids by default. */
export function claudeAccountRowDetail(
  account: ClaudeChatAccountOption,
  all: readonly ClaudeChatAccountOption[]
): string | undefined {
  const sameName = all.filter(
    (other) => claudeAccountFullName(other) === claudeAccountFullName(account)
  )
  if (sameName.length > 1) {
    return account.shortId
  }
  return account.displayName?.trim() ? account.label : undefined
}

export function claudeChatAccountSourceText(t: Translate, source: ClaudeChatAccountSource): string {
  return source === 'pin'
    ? t('overhedge.chatAccount.source.pin', 'Pinned to this chat')
    : source === 'coordinator'
      ? t('overhedge.chatAccount.source.coordinator', 'From coordinator')
      : t('overhedge.chatAccount.source.global', 'Follows host default')
}

export type ClaudeChatAccountPillView = {
  /** Text on the pill. */
  short: string
  /** The account's full name (tooltip, menu header). */
  full: string
  source: ClaudeChatAccountSource
  sourceText: string
  pinned: boolean
  /** The chat's pin names a removed account. */
  stale: boolean
  /** The running Claude still uses another account; the change applies at the next message. */
  switchesAtNextMessage: boolean
  /** Tooltip lines, first line the full name. */
  tooltip: string[]
}

function nameOf(
  accounts: readonly ClaudeChatAccountOption[],
  id: string | null,
  short: boolean
): string {
  const account = id === null ? undefined : accounts.find((entry) => entry.id === id)
  if (!account) {
    return id === null ? SYSTEM_DEFAULT : id.slice(0, 8)
  }
  return short ? claudeAccountShortName(account) : claudeAccountFullName(account)
}

/** What the pill would say for a chat on `accountId` (null: System default). */
export function claudeChatAccountShortLabel(
  accounts: readonly ClaudeChatAccountOption[],
  accountId: string | null
): string {
  return nameOf(accounts, accountId, true)
}

/** Null hides the pill: no managed accounts on the host (nothing to choose) or no such chat. */
export function claudeChatAccountPillView(
  t: Translate,
  accounts: readonly ClaudeChatAccountOption[],
  chat: ClaudeChatAccountsChat | null
): ClaudeChatAccountPillView | null {
  if (!chat || accounts.length === 0) {
    return null
  }
  const full = nameOf(accounts, chat.accountId, false)
  const sourceText = claudeChatAccountSourceText(t, chat.source)
  const stale = chat.stalePinId !== undefined
  const switchesAtNextMessage =
    chat.runningAccountId !== undefined && chat.runningAccountId !== chat.accountId
  const tooltip = [full, sourceText]
  if (stale) {
    tooltip.push(
      chat.source === 'coordinator'
        ? t(
            'overhedge.chatAccount.staleCoordinator',
            'Pinned to a removed account; follows its coordinator until you pick one'
          )
        : t(
            'overhedge.chatAccount.stale',
            'Pinned to a removed account; follows host default until you pick one'
          )
    )
  }
  if (switchesAtNextMessage) {
    tooltip.push(
      t(
        'overhedge.chatAccount.switchesAtNextMessage',
        'Runs on {{value0}} now; switches at next message',
        { value0: nameOf(accounts, chat.runningAccountId ?? null, false) }
      )
    )
  }
  return {
    short: nameOf(accounts, chat.accountId, true),
    full,
    source: chat.source,
    sourceText,
    pinned: chat.source === 'pin',
    stale,
    switchesAtNextMessage,
    tooltip
  }
}

/** What the host-default row says: which account an unpinned chat would follow now. */
export function followHostDefaultLabel(
  t: Translate,
  accounts: readonly ClaudeChatAccountOption[],
  hostDefaultId: string | null | undefined
): string {
  const base = t('overhedge.chatAccount.followHostDefault', 'Follow host default')
  if (hostDefaultId === undefined) {
    return base
  }
  return t('overhedge.chatAccount.followHostDefaultNow', '{{value0}} (now: {{value1}})', {
    value0: base,
    value1: nameOf(accounts, hostDefaultId, false)
  })
}

export type ClaudeChatAccountChoice = { kind: 'pin'; accountId: string } | { kind: 'unpin' }

/** The `accounts.migrateClaudeChats` request a menu choice makes; the same one `/orca-account`
 *  (this chat) and `/orca-migrate --with-workers` (coordinator and workers) run. */
export function claudeChatMoveRequest(
  choice: ClaudeChatAccountChoice,
  chatId: string,
  withWorkers: boolean
): { to?: string; unpin?: true; chatIds?: string[]; withWorkersOf?: string[] } {
  const scope = withWorkers ? { withWorkersOf: [chatId] } : { chatIds: [chatId] }
  return choice.kind === 'unpin' ? { unpin: true, ...scope } : { to: choice.accountId, ...scope }
}

/** The success toast after a move. */
export function claudeChatMoveSuccessText(
  t: Translate,
  accounts: readonly ClaudeChatAccountOption[],
  choice: ClaudeChatAccountChoice,
  withWorkers: boolean,
  options: { resuming?: boolean } = {}
): string {
  if (choice.kind === 'unpin') {
    return withWorkers
      ? t(
          'overhedge.chatAccount.toast.unpinnedGroup',
          'Coordinator and workers follow host default from their next message'
        )
      : t('overhedge.chatAccount.toast.unpinned', 'Chat follows host default from its next message')
  }
  const name = nameOf(accounts, choice.accountId, false)
  if (options.resuming) {
    return t('overhedge.chatAccount.toast.resuming', 'Moved to {{value0}} · continuing', {
      value0: name
    })
  }
  return withWorkers
    ? t(
        'overhedge.chatAccount.toast.movedGroup',
        'Coordinator and workers move to {{value0}} at their next message',
        { value0: name }
      )
    : t('overhedge.chatAccount.toast.moved', 'Chat moves to {{value0}} at its next message', {
        value0: name
      })
}

/** The host's own words when a move is refused, without its indentation. */
export function claudeChatMoveFailureText(
  lines: readonly string[] | undefined
): string | undefined {
  const text = (lines ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
  return text || undefined
}

/** The RPC's accounts with the names the user gave them (from the host's account list). */
export function claudeChatAccountOptions(
  accounts: readonly ClaudeChatAccountsAccount[],
  displayNames: ReadonlyMap<string, string>
): ClaudeChatAccountOption[] {
  return accounts.map((account) => {
    const displayName = displayNames.get(account.id)
    return displayName ? { ...account, displayName } : { ...account }
  })
}
