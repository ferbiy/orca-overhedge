// Overhedge: the account rules checked on the engine's 60 s tick: time (once), cron and usage
// rules, and chats that keep working past 100% of their account's 5-hour window on extra usage.
// See OVERHEDGE.md, "Account rules".
import type { AgentSessionUsageLimitWindow } from '../../../shared/agent-session/failures/agent-session-usage-limit'
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  ACCOUNT_RULE_DEFAULT_CHAT,
  describeAccountRuleTrigger,
  type AccountRule,
  type AccountSwitchTriggerKind
} from '../../../shared/claude-accounts/claude-account-rules'
import { latestAutomationOccurrenceAtOrBefore } from '../../../shared/automations/scheduling/automation-schedule-occurrences'
import type { HostUsageLimitCut } from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-chain'
import { latestAccountReading } from '../../providers/accounts/next-account-resolution'
import { fetchInactiveClaudeAccountUsage } from '../../rate-limits/providers/claude/claude-managed-account-usage'
import {
  canonicalClaudeChatId,
  pinnedClaudeAccountForChat,
  pinnedClaudeAccountForTerminal
} from '../chat-pins/claude-chat-account-pins'
import type { AccountRulesHost } from './account-rules-runtime'
import { accountRuleLabel } from './account-switch-run'
import { limitReason } from './account-switch-facts'
import { freshClaudeUsage, noteFreshClaudeUsage } from './account-rule-usage'

/** Watched accounts (an at-usage rule names them) are read this often, beside upstream's 15 min. */
const WATCHED_USAGE_READ_MS = 4 * 60_000
/** A rule does not fire again for the same chat within this long. */
const REFIRE_GUARD_MS = 10 * 60_000
/** Chats whose last turn is older than this are left alone by the extra-usage 5h check. */
const ACTIVE_CHAT_MS = 30 * 60_000

export type SwitchInput = {
  chatId: string
  from: string | null
  rule: Pick<AccountRule, 'id' | 'target' | 'fallbacks'>
  trigger: AccountSwitchTriggerKind
  reason: string
  cut?: HostUsageLimitCut
  /** Accounts this trigger may not move the chat to, with why (see chooseAccountTarget). */
  exclude?: (accountId: string) => Promise<string | null>
}

export type AccountRuleTriggerPorts = {
  rules: () => Promise<AccountRule[]>
  limitRule: (
    chatId: string,
    window: AgentSessionUsageLimitWindow | undefined,
    implicit: boolean
  ) => Promise<Pick<AccountRule, 'id' | 'target' | 'fallbacks'> | null>
  switchFor: (input: SwitchInput) => Promise<void>
  markFired: (ruleId: string) => Promise<void>
}

export class AccountRuleTriggers {
  private readonly firedAt = new Map<string, number>()

  constructor(
    private readonly host: AccountRulesHost,
    private readonly ports: AccountRuleTriggerPorts
  ) {}

  currentAccount(chatId: string): string | null | undefined {
    const router = this.host.router()
    if (!router) {
      return undefined
    }
    if (chatId.startsWith('terminal:')) {
      const paneKey = chatId.slice('terminal:'.length)
      const pinned = pinnedClaudeAccountForTerminal(router, paneKey)?.accountId
      if (pinned) {
        return pinned
      }
      // An unpinned pane that still runs Claude launched on the host's selection; Orca does not
      // record the selection at its launch, so the current one is the best known. A closed pane
      // has no account.
      return this.host.terminalRunning(paneKey)
        ? (router.selectedProfile()?.accountId ?? null)
        : undefined
    }
    const record = this.host.host()?.deps.store.getRecord(chatId)
    if (!record) {
      return undefined
    }
    return (
      pinnedClaudeAccountForChat(router, chatId)?.accountId ??
      record.launchedAccount?.accountId ??
      router.selectedProfile()?.accountId ??
      null
    )
  }

  private async usageOf(accountId: string, watched: boolean): Promise<ProviderRateLimits | null> {
    const now = this.host.now()
    const cached = latestAccountReading(
      this.host.rateLimits()?.cachedAccountUsage('claude', true),
      accountId
    )
    const own = freshClaudeUsage(accountId)
    if (
      watched &&
      (!own || now - own.at >= WATCHED_USAGE_READ_MS) &&
      (!cached || now - cached.updatedAt >= WATCHED_USAGE_READ_MS)
    ) {
      const fresh = await fetchInactiveClaudeAccountUsage({ id: accountId }).catch(() => null)
      if (fresh?.status === 'ok') {
        noteFreshClaudeUsage(accountId, fresh, now)
      }
    }
    const mine = freshClaudeUsage(accountId)
    if (mine && (!cached || mine.at > cached.updatedAt)) {
      return mine.limits
    }
    return cached?.status === 'ok' ? cached : (mine?.limits ?? null)
  }

  /** A usage rule never moves a chat onto an account already at its threshold, or it would
   *  bounce between two spent accounts on every tick. */
  private async overThreshold(
    accountId: string,
    trigger: { window: '5h' | 'weekly'; percent: number }
  ): Promise<string | null> {
    const usage = await this.usageOf(accountId, true)
    const window = trigger.window === '5h' ? usage?.session : usage?.weekly
    return window && window.usedPercent >= trigger.percent
      ? `${accountRuleLabel(this.host, accountId)}: already at ${Math.round(window.usedPercent)}% ${trigger.window === '5h' ? '5-hour' : 'weekly'} usage`
      : null
  }

  private fireGuard(key: string): boolean {
    const now = this.host.now()
    const last = this.firedAt.get(key)
    if (last !== undefined && now - last < REFIRE_GUARD_MS) {
      return false
    }
    this.firedAt.set(key, now)
    return true
  }

  /** Time, cron and usage rules, then the extra-usage 5h check. */
  async check(): Promise<void> {
    const now = this.host.now()
    for (const rule of await this.ports.rules()) {
      if (rule.chatId === ACCOUNT_RULE_DEFAULT_CHAT || rule.trigger.kind === 'limit') {
        continue
      }
      const from = this.currentAccount(rule.chatId)
      if (from === undefined) {
        continue
      }
      let due = false
      // No clock time here: chat lines and notifications are read in other time zones.
      let reason =
        rule.trigger.kind === 'time'
          ? 'rule: a scheduled switch'
          : `rule: ${describeAccountRuleTrigger(rule.trigger)}`
      if (rule.trigger.kind === 'time') {
        due = rule.trigger.at <= now
      } else if (rule.trigger.kind === 'cron') {
        const last = (() => {
          try {
            return latestAutomationOccurrenceAtOrBefore(
              rule.trigger.cron,
              rule.createdAt,
              now,
              rule.trigger.timezone
            )
          } catch {
            return null
          }
        })()
        due = last !== null && last > (rule.lastFiredAt ?? rule.createdAt)
      } else if (from !== null) {
        const usage = await this.usageOf(from, true)
        const window = rule.trigger.window === '5h' ? usage?.session : usage?.weekly
        if (window && window.usedPercent >= rule.trigger.percent) {
          due = true
          reason = `${rule.trigger.window === '5h' ? '5-hour' : 'weekly'} usage on ${accountRuleLabel(this.host, from)} at ${Math.round(window.usedPercent)}%`
        }
      }
      if (!due || !this.fireGuard(`${rule.id}:${from ?? ''}`)) {
        continue
      }
      if (
        rule.target.kind === 'account' &&
        rule.target.accountId === from &&
        !rule.fallbacks?.length
      ) {
        await this.ports.markFired(rule.id)
        continue
      }
      const usage = rule.trigger.kind === 'usage' ? rule.trigger : null
      await this.ports.switchFor({
        chatId: rule.chatId,
        from,
        rule,
        trigger: usage ? 'usage' : 'time',
        reason,
        ...(usage ? { exclude: (id: string) => this.overThreshold(id, usage) } : {})
      })
    }
    await this.checkExtraUsage(now)
  }

  /** With extra usage on, a 5h limit stops nothing, so no limit is seen: a chat that keeps
   *  working past 100% of its account's 5-hour window is moved as if it had hit the limit. */
  private async checkExtraUsage(now: number): Promise<void> {
    const chats = this.host.host()
    const router = this.host.router()
    if (!chats || !router) {
      return
    }
    const spent = new Map<string, boolean>()
    for (const record of chats.deps.store.listRecords()) {
      // Only a turn still running: one a limit stopped is moved (and continued) by its limit.
      if (
        record.provider !== 'claude' ||
        record.lastTurn?.state !== 'open' ||
        now - record.lastTurn.at > ACTIVE_CHAT_MS
      ) {
        continue
      }
      const pin = pinnedClaudeAccountForChat(router, record.sessionId)
      const from = record.launchedAccount?.accountId ?? pin?.accountId
      if (!from || (pin && pin.accountId !== from)) {
        continue
      }
      if (!spent.has(from)) {
        const usage = await this.usageOf(from, false)
        spent.set(from, (usage?.session?.usedPercent ?? 0) >= 100)
      }
      if (!spent.get(from)) {
        continue
      }
      const chatId = canonicalClaudeChatId(record.sessionId)
      const rule = await this.ports.limitRule(chatId, 'session', pin !== null)
      if (!rule || !this.fireGuard(`extra:${chatId}:${from}`)) {
        continue
      }
      await this.ports.switchFor({
        chatId: record.sessionId,
        from,
        rule,
        trigger: 'limit',
        reason: `${limitReason(accountRuleLabel(this.host, from), 'session', undefined, this.host.now())} (running on extra usage)`
      })
    }
  }
}
