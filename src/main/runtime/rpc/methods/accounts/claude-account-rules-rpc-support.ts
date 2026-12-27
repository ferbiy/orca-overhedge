// Overhedge: helpers of the account rule RPC methods (claude-account-rules-rpc.ts): chat ids, labels,
// the rule list as the CLI and the pill show it. See OVERHEDGE.md, "Account rules".
import type { RpcContext } from '../../core'
import { denyRpcMethodForCaller, OWNER_RPC_CALLER_SCOPE } from '../../callers/rpc-caller-scope'
import {
  ACCOUNT_RULE_DEFAULT_CHAT,
  describeAccountRule,
  type AccountRule
} from '../../../../../shared/claude-accounts/claude-account-rules'
import { parseOrcaSessionAddress } from '../../../../../shared/agent-session/identity/orca-session-address'
import { nextAutomationOccurrenceAfter } from '../../../../../shared/automations/scheduling/automation-schedule-occurrences'
import { getClaudeProfileRouter } from '../../../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  canonicalClaudeChatId,
  claudeAccountLabel
} from '../../../../claude-accounts/chat-pins/claude-chat-account-pins'
import { agentStatusRows } from './claude-terminal-restart-port'

export const ACCOUNT_RULE_CHANGE_METHOD = 'accounts.claudeAccountRuleAdd'

export const NOT_AVAILABLE = 'Managed Claude accounts are not available on this host.'

export function canChange(ctx: RpcContext): boolean {
  return (
    denyRpcMethodForCaller(
      ctx.callerScope ?? OWNER_RPC_CALLER_SCOPE,
      ACCOUNT_RULE_CHANGE_METHOD,
      'accounts-admin',
      'not-shared'
    ) === null
  )
}

export function labels() {
  const accounts = getClaudeProfileRouter()?.savedAccounts() ?? []
  const labelOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id)
    return account ? claudeAccountLabel(account) : `${id} (no longer on this host)`
  }
  return { accounts, labelOf }
}

/** A chat id as the CLI or a chat gives it: a session id (bare or `orca_session_id:`), `terminal:`
 *  plus a pane, or `default`; null when it names no Claude chat on this host. */
export function chatIdOf(raw: string, ctx: RpcContext): string | null {
  if (raw === ACCOUNT_RULE_DEFAULT_CHAT) {
    return raw
  }
  if (raw.startsWith('terminal:')) {
    const pane = raw.slice('terminal:'.length)
    return agentStatusRows(ctx).some((row) => row.paneKey === pane && row.agentType === 'claude')
      ? raw
      : null
  }
  const id = parseOrcaSessionAddress(raw) ?? raw
  const record = getStructuredAgentSessionHost()?.deps.store.getRecord(id)
  return record?.provider === 'claude' ? canonicalClaudeChatId(id) : null
}

export function nextAt(rule: AccountRule, now: number): number | undefined {
  if (rule.trigger.kind === 'time') {
    return rule.trigger.at
  }
  if (rule.trigger.kind === 'cron') {
    try {
      return nextAutomationOccurrenceAfter(
        rule.trigger.cron,
        rule.createdAt,
        Math.max(now, rule.lastFiredAt ?? 0),
        rule.trigger.timezone
      )
    } catch {
      return undefined
    }
  }
  return undefined
}

export function viewOf(rules: AccountRule[], labelOf: (id: string) => string, now: number) {
  return rules.map((rule) => ({
    ...rule,
    description: describeAccountRule(rule, labelOf),
    ...(nextAt(rule, now) !== undefined ? { nextAt: nextAt(rule, now) } : {})
  }))
}

export const NONE: readonly string[] = []
