// Overhedge: the words of the Claude account commands: the terminal resume line and instruction,
// the "no managed accounts" notice and `/orca-account`'s answer.
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import { claudeAccountLabel, readClaudeChatPin } from './claude-chat-account-pins'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'
import { claudeAccountNames } from './claude-chat-account-migration'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { CLAUDE_INJECTED_CONFIG_DIR_ENV } from '../../../shared/agent-accounts/claude/claude-profile-routing'
import {
  claudeChatAccount,
  type ClaudeChatAccountDeps,
  type ClaudeChatRecordLike,
  type ClaudeTerminalChat
} from './claude-chat-account-current'

/** The shell line that resumes a terminal chat under `home` (null: the global selection). Clearing
 *  Orca's injected marker makes the pane's claude function keep this config dir. */
export function claudeTerminalResumeLine(
  home: string | null,
  claudeSessionId: string | null
): string {
  const resume = claudeSessionId ? ` --resume ${quotePosixShell(claudeSessionId)}` : ''
  return home === null
    ? `CLAUDE_CONFIG_DIR= claude${resume}`
    : `${CLAUDE_INJECTED_CONFIG_DIR_ENV}= CLAUDE_CONFIG_DIR=${quotePosixShell(home)} claude${resume}`
}

/** Not restarted in place: the user runs this once in that terminal after its turn ends. */
export function terminalMigrationInstruction(
  pane: ClaudeTerminalChat,
  home: string | null,
  why?: string
): string {
  const line = claudeTerminalResumeLine(home, pane.claudeSessionId)
  const prefix = `  terminal ${pane.paneKey}: ${why ? `not restarted automatically (${why}); ` : ''}`
  if (home === null) {
    return `${prefix}unpinned; new shells in this pane follow the global account. To switch the running Claude now, type /exit when idle, then run: ${line}`
  }
  return `${prefix}when idle, type /exit, then run: ${line}`
}

export const NO_MANAGED_ACCOUNTS =
  'This Orca host has no managed Claude accounts, so there is nothing to pin. Add one with `orca account add`; until then every chat uses the System default login.'

export function describeChatAccount(
  deps: ClaudeChatAccountDeps,
  record: ClaudeChatRecordLike,
  accounts: readonly ClaudeManagedAccount[]
): string {
  const current = claudeChatAccount(deps, record)
  const label = (id: string | null) => {
    const account = accounts.find((entry) => entry.id === id)
    return account ? claudeAccountLabel(account) : 'System default'
  }
  const why =
    current.source === 'pin'
      ? 'pinned to this chat'
      : current.source === 'coordinator'
        ? 'inherited from its coordinator'
        : 'follows the global selection'
  const rawPin = readClaudeChatPin(claudeChatAccountPinsFor(deps.router), record.sessionId)
  const stale =
    rawPin && !accounts.some((account) => account.id === rawPin)
      ? [
          `Warning: this chat is pinned to account ${rawPin}, which no longer exists on this host; it follows ${current.source === 'coordinator' ? 'its coordinator' : 'the global selection'} until you move it.`
        ]
      : []
  return [
    ...stale,
    `This chat's Claude account: ${label(current.accountId)} (${why}).`,
    `Accounts: ${claudeAccountNames(accounts)}.`,
    'Pin this chat with /orca-account <account>, unpin it with /orca-account auto; a coordinator and its workers with /orca-migrate <account> --with-workers.'
  ].join('\n')
}
