// Overhedge: the account rules engine, one per host process. Limits come in as they are seen (the
// chat usage-limit sweep and the terminal turn-end observer each call one slot here); time, cron
// and usage rules are checked on a 60 s tick. Every switch goes through runAccountSwitch.
// See OVERHEDGE.md, "Account rules".
import type { AgentStatusIpcPayload } from '../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { AgentSessionUsageLimitWindow } from '../../../shared/agent-session/failures/agent-session-usage-limit'
import {
  ACCOUNT_RULE_DEFAULT_CHAT,
  accountRuleLimitCovers,
  type AccountRule,
  type AccountRuleTarget
} from '../../../shared/claude-accounts/claude-account-rules'
import type { HostUsageLimitCut } from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-chain'
import { detectClaudeTerminalUsageLimit } from '../../runtime/terminal/recovery/terminal-usage-limit-detect'
import {
  canonicalClaudeChatId,
  pinnedClaudeAccountForChat,
  pinnedClaudeAccountForTerminal,
  terminalChatPinKey
} from '../chat-pins/claude-chat-account-pins'
import { accountRuleStoreFor } from './account-rule-store'
import {
  markRuleFired,
  recordRefusal,
  ruleGate,
  ruleSettings,
  ruleTarget
} from './account-rule-actions'
import { AccountRuleTriggers, type SwitchInput } from './account-rule-triggers'
import { setAccountRulesSlotTarget } from './account-rules-slots'
import {
  accountRulesHost,
  setAccountRulesRuntime,
  type AccountRulesHost
} from './account-rules-runtime'
import { accountRuleLabel, runAccountSwitch } from './account-switch-run'
import { chatAccountSnapshot, limitReason } from './account-switch-facts'

const TICK_MS = 60_000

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
  private ticking = false
  private readonly triggers: AccountRuleTriggers

  constructor(private readonly host: AccountRulesHost) {
    this.triggers = new AccountRuleTriggers(host, {
      rules: () => this.rules(),
      limitRule: (chatId, window, implicit) => this.limitRule(chatId, window, implicit),
      switchFor: (input) => this.switchFor(input),
      markFired: (ruleId) => markRuleFired(this.host, ruleId)
    })
  }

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

  /** Whether pinned chats without a rule move on a limit. */
  private async followsLimits(): Promise<boolean> {
    const mode = (await ruleSettings(this.host))?.followLimits ?? 'auto'
    return (
      mode === 'on' || (mode === 'auto' && this.host.settings()?.automaticAccountSwitching === true)
    )
  }

  /** The rule for a chat's limit: its own, else the host default, else following limits. */
  private async limitRule(
    chatId: string,
    window: AgentSessionUsageLimitWindow | undefined,
    implicit: boolean
  ): Promise<Pick<AccountRule, 'id' | 'target' | 'fallbacks'> | null> {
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

  private async switchFor(input: SwitchInput): Promise<void> {
    const { chatId, from, rule, trigger, reason, cut, exclude } = input
    const expected = chatAccountSnapshot(this.host, chatId)
    const target = await ruleTarget(this.host, from, rule, chatId, exclude)
    if (!target.ok) {
      this.host.log(`${chatId} stays on ${from ?? 'System default'}: ${target.reason}`)
      await recordRefusal(this.host, chatId, from, trigger, reason, target.reason)
      return
    }
    const event = await runAccountSwitch(this.host, {
      chatId,
      from,
      to: target.accountId,
      trigger,
      reason,
      expected,
      ...(cut ? { cut } : {})
    })
    if (event.ok && rule.id !== 'follow-limits') {
      await markRuleFired(this.host, rule.id)
    }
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
      reason: limitReason(
        accountRuleLabel(this.host, spent),
        window,
        cut.resetsAt,
        this.host.now()
      ),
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
        reason: limitReason(
          accountRuleLabel(this.host, from),
          window,
          limit.resetsAt,
          this.host.now()
        )
      })
    }).catch((error: unknown) =>
      this.host.log(`limit on ${paneKey}: ${error instanceof Error ? error.message : 'unknown'}`)
    )
  }

  /** The account a chat (or `terminal:` pane) runs on now, as far as Orca knows. */
  /** Time, cron and usage rules; and the 5h limit of a chat that keeps going on extra usage. */
  async tick(): Promise<void> {
    if (this.ticking) {
      return
    }
    this.ticking = true
    try {
      await this.serial(() => this.triggers.check())
    } catch (error) {
      this.host.log(`tick: ${error instanceof Error ? error.message : 'unknown'}`)
    } finally {
      this.ticking = false
    }
  }

  /** For `orca account rule add`: what a new rule's target resolves to now. */
  async previewTarget(chatId: string, target: AccountRuleTarget, fallbacks?: string[]) {
    return ruleTarget(
      this.host,
      this.triggers.currentAccount(chatId) ?? null,
      { target, ...(fallbacks ? { fallbacks } : {}) },
      chatId
    )
  }

  /** The gate for manual moves (`orca account migrate`, /orca-account, the pill). */
  manualGate(
    from: string | null,
    to: string
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    return ruleSettings(this.host).then((settings) =>
      ruleGate(this.host, from, to, settings?.allowedAccounts ?? [])
    )
  }
}

let engine: AccountRulesEngine | null = null

export function accountRulesEngine(): AccountRulesEngine {
  engine ??= new AccountRulesEngine(accountRulesHost)
  return engine
}

/** Runtime construction slot: hands over the runtime. The tick starts with the app's runtime
 *  (startAccountRulesTick), so a runtime a test builds leaves no interval behind. */
export function installAccountRules(runtime: unknown): void {
  setAccountRulesRuntime(runtime)
  setAccountRulesSlotTarget(accountRulesEngine())
}

/** Slot in createSharedOrcaRuntime (desktop and headless): time, cron and usage rules tick. */
export function startAccountRulesTick(): void {
  accountRulesEngine().start()
}
