// Overhedge: the account rules engine, one per host process. Limits come in as they are seen (the
// chat usage-limit sweep and the terminal turn-end observer each call one slot here); time, cron
// and usage rules are checked on a 60 s tick. Every switch goes through runAccountSwitch.
// See OVERHEDGE.md, "Account rules".
import type { AgentStatusIpcPayload } from '../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { AgentSessionUsageLimitWindow } from '../../../shared/agent-session/failures/agent-session-usage-limit'
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  ACCOUNT_RULE_DEFAULT_CHAT,
  accountRuleLimitCovers,
  describeAccountRuleTrigger,
  type AccountRule,
  type AccountRuleTarget,
  type AccountSwitchTriggerKind
} from '../../../shared/claude-accounts/claude-account-rules'
import { latestAutomationOccurrenceAtOrBefore } from '../../../shared/automations/scheduling/automation-schedule-occurrences'
import type { HostUsageLimitCut } from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-chain'
import { latestAccountReading } from '../../providers/accounts/next-account-resolution'
import { fetchInactiveClaudeAccountUsage } from '../../rate-limits/providers/claude/claude-managed-account-usage'
import { detectClaudeTerminalUsageLimit } from '../../runtime/terminal/recovery/terminal-usage-limit-detect'
import {
  canonicalClaudeChatId,
  pinnedClaudeAccountForChat,
  pinnedClaudeAccountForTerminal,
  terminalChatPinKey
} from '../chat-pins/claude-chat-account-pins'
import { claudeAccountPreparation } from '../chat-pins/claude-chat-account-preparation'
import { orcaNotices } from '../../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import { accountRuleStoreFor } from './account-rule-store'
import { chooseAccountTarget } from './account-rule-target'
import { checkAccountSwitch } from './account-switch-gate'
import {
  accountRulesHost,
  setAccountRulesRuntime,
  type AccountRulesHost
} from './account-rules-runtime'
import {
  accountRuleLabel,
  limitReason,
  runAccountSwitch,
  accountRuleUserHome
} from './account-switch-run'

const TICK_MS = 60_000
/** Watched accounts (an at-usage rule names them) are read this often, beside upstream's 15 min. */
const WATCHED_USAGE_READ_MS = 4 * 60_000
/** A rule does not fire again for the same chat within this long. */
const REFIRE_GUARD_MS = 10 * 60_000
/** Chats whose last turn is older than this are left alone by the extra-usage 5h check. */
const ACTIVE_CHAT_MS = 30 * 60_000

type Limit = {
  window?: AgentSessionUsageLimitWindow
  resetsAt?: number
  blockers?: { scope: string }[]
}

function limitWindow(limit: Limit): AgentSessionUsageLimitWindow | undefined {
  if (limit.window) {
    return limit.window
  }
  const scope = limit.blockers?.[0]?.scope
  return scope === '5h'
    ? 'session'
    : scope === '7d' || scope?.endsWith('Weekly')
      ? 'weekly'
      : undefined
}

export class AccountRulesEngine {
  private timer: ReturnType<typeof setInterval> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  /** Limits already acted on (chat id + turn), so a sweep that sees one again does nothing. */
  private readonly handledCuts = new Map<string, number>()
  private readonly firedAt = new Map<string, number>()
  private readonly ownReadings = new Map<string, { limits: ProviderRateLimits; at: number }>()
  private ticking = false

  constructor(private readonly host: AccountRulesHost) {}

  start(): void {
    if (this.timer) {
      return
    }
    this.timer = setInterval(() => void this.tick(), TICK_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
    }
    this.timer = null
  }

  private serial<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }

  private async rules(): Promise<AccountRule[]> {
    const router = this.host.router()
    return router ? (await accountRuleStoreFor(router).read()).rules : []
  }

  private async settings() {
    const router = this.host.router()
    return router ? (await accountRuleStoreFor(router).read()).settings : null
  }

  /** Whether pinned chats without a rule move on a limit. */
  private async followsLimits(): Promise<boolean> {
    const mode = (await this.settings())?.followLimits ?? 'auto'
    return (
      mode === 'on' || (mode === 'auto' && this.host.settings()?.automaticAccountSwitching === true)
    )
  }

  private gate(from: string | null, to: string, allowed: readonly string[]) {
    const router = this.host.router()
    if (!router) {
      return Promise.resolve({
        ok: false as const,
        reason: 'No managed Claude accounts on this host.'
      })
    }
    return checkAccountSwitch({
      router,
      from,
      to,
      allowedAccounts: allowed,
      labelOf: (id) => accountRuleLabel(this.host, id),
      userHome: accountRuleUserHome()
    })
  }

  private async target(
    from: string | null,
    rule: Pick<AccountRule, 'target' | 'then'> | undefined,
    chatId: string
  ) {
    const router = this.host.router()
    const settings = this.host.settings()
    if (!router || !settings) {
      return { ok: false as const, reason: 'No managed Claude accounts on this host.' }
    }
    const allowed = (await this.settings())?.allowedAccounts ?? []
    return chooseAccountTarget(
      {
        settings: () => this.host.settings() ?? settings,
        rateLimits: () => this.host.rateLimits(),
        launchEnv: () => process.env,
        homeOf: (id) =>
          id === null ? router.systemDefaultHome() : claudeAccountPreparation(router, id).configDir,
        gate: (a, b) => this.gate(a, b, allowed),
        labelOf: (id) => accountRuleLabel(this.host, id),
        now: this.host.now
      },
      {
        from,
        ...(rule ? { rule } : {}),
        ...(chatId.startsWith('terminal:')
          ? {}
          : { record: this.host.host()?.deps.store.getRecord(chatId) ?? undefined })
      }
    )
  }

  /** The rule for a chat's limit: its own, else the host default, else following limits. */
  private async limitRule(
    chatId: string,
    window: AgentSessionUsageLimitWindow | undefined,
    implicit: boolean
  ): Promise<Pick<AccountRule, 'id' | 'target' | 'then'> | null> {
    const rules = (await this.rules()).filter(
      (rule) => rule.trigger.kind === 'limit' && accountRuleLimitCovers(rule.trigger.window, window)
    )
    const own = rules.find((rule) => rule.chatId === chatId)
    const fallback = rules.find((rule) => rule.chatId === ACCOUNT_RULE_DEFAULT_CHAT)
    const chosen = own ?? fallback
    if (chosen) {
      return chosen
    }
    return implicit && (await this.followsLimits())
      ? { id: 'follow-limits', target: { kind: 'next' } }
      : null
  }

  private async switchFor(input: {
    chatId: string
    from: string | null
    rule: Pick<AccountRule, 'id' | 'target' | 'then'>
    trigger: AccountSwitchTriggerKind
    reason: string
    cut?: HostUsageLimitCut
  }): Promise<void> {
    const { chatId, from, rule, trigger, reason, cut } = input
    const target = await this.target(from, rule, chatId)
    if (!target.ok) {
      this.host.log(`${chatId} stays on ${from ?? 'System default'}: ${target.reason}`)
      await this.refused(chatId, from, trigger, reason, target.reason)
      return
    }
    const event = await runAccountSwitch(this.host, {
      chatId,
      from,
      to: target.accountId,
      trigger,
      reason,
      ...(cut ? { cut } : {})
    })
    if (event.ok && rule.id !== 'follow-limits') {
      await this.markFired(rule.id)
    }
  }

  private async refused(
    chatId: string,
    from: string | null,
    trigger: AccountSwitchTriggerKind,
    reason: string,
    refusal: string
  ): Promise<void> {
    const router = this.host.router()
    const chats = this.host.host()
    if (!router) {
      return
    }
    const at = this.host.now()
    await accountRuleStoreFor(router)
      .update((state) => {
        state.events.push({
          id: `${at}-${chatId}`,
          at,
          chatId,
          from,
          to: '',
          trigger,
          reason,
          ok: false,
          refusal
        })
      })
      .catch(() => {})
    if (chats && !chatId.startsWith('terminal:')) {
      await orcaNotices(chats)(
        chatId,
        `overhedge-account-switch-refused:${at}`,
        `Orca did not move this chat (${reason}): ${refusal}`
      ).catch(() => null)
    }
  }

  private async markFired(ruleId: string): Promise<void> {
    const router = this.host.router()
    if (!router) {
      return
    }
    const at = this.host.now()
    await accountRuleStoreFor(router)
      .update((state) => {
        const rule = state.rules.find((entry) => entry.id === ruleId)
        if (!rule) {
          return
        }
        if (rule.trigger.kind === 'time') {
          state.rules = state.rules.filter((entry) => entry.id !== ruleId)
        } else {
          rule.lastFiredAt = at
        }
      })
      .catch(() => {})
  }

  /** Slot: the chat usage-limit sweep saw `cut` on chat `id` (every pass, so this dedupes). */
  noteChatLimit(id: string, cut: HostUsageLimitCut | null): void {
    if (!cut || cut.signedOut || cut.switchOnly) {
      return
    }
    const key = `${id}:${cut.turnItemId}`
    const now = this.host.now()
    if (this.handledCuts.has(key) || (cut.resetsAt !== undefined && cut.resetsAt <= now)) {
      return
    }
    this.handledCuts.set(key, now)
    if (this.handledCuts.size > 2000) {
      this.handledCuts.delete(this.handledCuts.keys().next().value ?? '')
    }
    void this.serial(() => this.handleChatLimit(id, cut)).catch((error: unknown) =>
      this.host.log(`limit on ${id}: ${error instanceof Error ? error.message : 'unknown'}`)
    )
  }

  private async handleChatLimit(id: string, cut: HostUsageLimitCut): Promise<void> {
    const router = this.host.router()
    const record = this.host.host()?.deps.store.getRecord(id)
    if (!router || !record || record.provider !== 'claude') {
      return
    }
    const chatId = canonicalClaudeChatId(id)
    const pin = pinnedClaudeAccountForChat(router, id)
    const spent =
      cut.launchAccount?.accountId ??
      record.launchedAccount?.accountId ??
      pin?.accountId ??
      router.selectedProfile()?.accountId ??
      null
    // Someone already moved it: the next send runs on the new pin.
    if (pin && pin.accountId !== spent) {
      return
    }
    const hostAccount = router.selectedProfile()?.accountId ?? null
    // Upstream's host switch handles an unpinned chat on the host's own account.
    const implicit = pin !== null || spent !== hostAccount
    const window = limitWindow(cut)
    const rule = await this.limitRule(chatId, window, implicit)
    if (!rule) {
      return
    }
    await this.switchFor({
      chatId: id,
      from: spent,
      rule,
      trigger: 'limit',
      reason: limitReason(accountRuleLabel(this.host, spent), window, cut.resetsAt),
      cut
    })
  }

  /** Slot: a terminal pane's turn ended; act when its Claude stopped on a usage limit. */
  noteTerminalTurnEnd(paneKey: string, row: AgentStatusIpcPayload | null, remote: boolean): void {
    if (remote || !row || row.agentType !== 'claude') {
      return
    }
    const now = this.host.now()
    const limit = detectClaudeTerminalUsageLimit(row, now)
    if (!limit) {
      return
    }
    const key = `${terminalChatPinKey(paneKey)}:${row.mainAgent?.stateStartedAt ?? now}`
    if (this.handledCuts.has(key)) {
      return
    }
    this.handledCuts.set(key, now)
    void this.serial(async () => {
      const router = this.host.router()
      const pin = router ? pinnedClaudeAccountForTerminal(router, paneKey) : null
      const chatId = terminalChatPinKey(paneKey)
      const window = limitWindow(limit)
      // An unpinned pane's account is not known to Orca; only its own rule moves it.
      const rule = await this.limitRule(chatId, window, pin !== null)
      if (!rule || (!pin && rule.id === 'follow-limits')) {
        return
      }
      const from = pin?.accountId ?? null
      await this.switchFor({
        chatId,
        from,
        rule,
        trigger: 'limit',
        reason: limitReason(accountRuleLabel(this.host, from), window, limit.resetsAt)
      })
    }).catch((error: unknown) =>
      this.host.log(`limit on ${paneKey}: ${error instanceof Error ? error.message : 'unknown'}`)
    )
  }

  /** The account a chat (or `terminal:` pane) runs on now, as far as Orca knows. */
  private currentAccount(chatId: string): string | null | undefined {
    const router = this.host.router()
    if (!router) {
      return undefined
    }
    if (chatId.startsWith('terminal:')) {
      return pinnedClaudeAccountForTerminal(router, chatId.slice('terminal:'.length))?.accountId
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
    const own = this.ownReadings.get(accountId)
    if (
      watched &&
      (!own || now - own.at >= WATCHED_USAGE_READ_MS) &&
      (!cached || now - cached.updatedAt >= WATCHED_USAGE_READ_MS)
    ) {
      const fresh = await fetchInactiveClaudeAccountUsage({ id: accountId }).catch(() => null)
      if (fresh?.status === 'ok') {
        this.ownReadings.set(accountId, { limits: fresh, at: now })
      }
    }
    const mine = this.ownReadings.get(accountId)
    if (mine && (!cached || mine.at > cached.updatedAt)) {
      return mine.limits
    }
    return cached?.status === 'ok' ? cached : (mine?.limits ?? null)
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

  /** Time, cron and usage rules; and the 5h limit of a chat that keeps going on extra usage. */
  async tick(): Promise<void> {
    if (this.ticking) {
      return
    }
    this.ticking = true
    try {
      await this.serial(() => this.checkRules())
    } catch (error) {
      this.host.log(`tick: ${error instanceof Error ? error.message : 'unknown'}`)
    } finally {
      this.ticking = false
    }
  }

  private async checkRules(): Promise<void> {
    const now = this.host.now()
    for (const rule of await this.rules()) {
      if (rule.chatId === ACCOUNT_RULE_DEFAULT_CHAT || rule.trigger.kind === 'limit') {
        continue
      }
      const from = this.currentAccount(rule.chatId)
      if (from === undefined) {
        continue
      }
      let due = false
      let reason = `rule: ${describeAccountRuleTrigger(rule.trigger)}`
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
      if (rule.target.kind === 'account' && rule.target.accountId === from && !rule.then?.length) {
        await this.markFired(rule.id)
        continue
      }
      await this.switchFor({
        chatId: rule.chatId,
        from,
        rule,
        trigger: rule.trigger.kind === 'usage' ? 'usage' : 'time',
        reason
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
      const rule = await this.limitRule(chatId, 'session', pin !== null)
      if (!rule || !this.fireGuard(`extra:${chatId}:${from}`)) {
        continue
      }
      await this.switchFor({
        chatId: record.sessionId,
        from,
        rule,
        trigger: 'limit',
        reason: `${limitReason(accountRuleLabel(this.host, from), 'session', undefined)} (running on extra usage)`
      })
    }
  }

  /** For `orca account rule add`: what a new rule's target resolves to now. */
  async previewTarget(chatId: string, target: AccountRuleTarget, then?: string[]) {
    return this.target(
      this.currentAccount(chatId) ?? null,
      { target, ...(then ? { then } : {}) },
      chatId
    )
  }

  /** The gate for manual moves (`orca account migrate`, /orca-account, the pill). */
  manualGate(
    from: string | null,
    to: string
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    return this.settings().then((settings) => this.gate(from, to, settings?.allowedAccounts ?? []))
  }
}

let engine: AccountRulesEngine | null = null

export function accountRulesEngine(): AccountRulesEngine {
  engine ??= new AccountRulesEngine(accountRulesHost)
  return engine
}

/** Runtime construction slot: hands over the runtime and starts the tick. */
export function installAccountRules(runtime: unknown): void {
  setAccountRulesRuntime(runtime)
  accountRulesEngine().start()
}

/** Chat usage-limit sweep slot. */
export function overhedgeNoteChatLimit(id: string, cut: HostUsageLimitCut | null): void {
  engine?.noteChatLimit(id, cut)
}

/** Terminal turn-end slot. */
export function overhedgeNoteTerminalTurnEnd(
  paneKey: string,
  row: AgentStatusIpcPayload | null | undefined,
  remote: boolean
): void {
  engine?.noteTerminalTurnEnd(paneKey, row ?? null, remote)
}
