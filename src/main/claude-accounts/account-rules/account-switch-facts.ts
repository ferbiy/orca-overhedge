// Overhedge: small facts about a switch the account rules engine and its triggers share: what
// decides a chat's account now, and a limit in plain words. See OVERHEDGE.md, "Account rules".
import { formatAccountRuleIn } from '../../../shared/claude-accounts/claude-account-rules'
import {
  pinnedClaudeAccountForChat,
  pinnedClaudeAccountForTerminal
} from '../chat-pins/claude-chat-account-pins'
import { TERMINAL_PREFIX } from '../chat-pins/claude-chat-account-orchestration'
import type { AccountRulesHost } from './account-rules-runtime'

/** What decides a chat's account now: its pin (or its coordinator's) and the host's selection. */
export function chatAccountSnapshot(host: AccountRulesHost, chatId: string): string {
  const router = host.router()
  if (!router) {
    return ''
  }
  const pin = chatId.startsWith(TERMINAL_PREFIX)
    ? pinnedClaudeAccountForTerminal(router, chatId.slice(TERMINAL_PREFIX.length))
    : pinnedClaudeAccountForChat(router, chatId)
  return JSON.stringify([pin?.accountId ?? null, router.selectedProfile()?.accountId ?? null])
}

export function limitReason(
  accountLabel: string,
  window: string | undefined,
  resetsAt: number | undefined,
  now: number
): string {
  const name =
    window === 'session'
      ? '5-hour limit'
      : window?.startsWith('weekly')
        ? 'weekly limit'
        : 'usage limit'
  return `${name} on ${accountLabel}${resetsAt ? `, resets ${formatAccountRuleIn(resetsAt, now)}` : ''}`
}
