// Overhedge: what the account rules engine does around a switch: the gate with the host's
// allow-list, the target a rule picks, a refused switch, and a rule that fired.
// See OVERHEDGE.md, "Account rules".
import type {
  AccountRule,
  AccountSwitchTriggerKind
} from '../../../shared/claude-accounts/claude-account-rules'
import { claudeAccountPreparation } from '../chat-pins/claude-chat-account-preparation'
import { orcaNotices } from '../../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import { accountRuleStoreFor } from './account-rule-store'
import { chooseAccountTarget } from './account-rule-target'
import { withFreshClaudeUsage } from './account-rule-usage'
import { checkAccountSwitch } from './account-switch-gate'
import type { AccountRulesHost } from './account-rules-runtime'
import { accountRuleLabel, accountRuleUserHome } from './account-switch-run'

export async function ruleSettings(host: AccountRulesHost) {
  const router = host.router()
  return router ? (await accountRuleStoreFor(router).read()).settings : null
}

export function ruleGate(
  host: AccountRulesHost,
  from: string | null,
  to: string,
  allowed: readonly string[]
) {
  const router = host.router()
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
    labelOf: (id) => accountRuleLabel(host, id),
    userHome: accountRuleUserHome()
  })
}

export async function ruleTarget(
  host: AccountRulesHost,
  from: string | null,
  rule: Pick<AccountRule, 'target' | 'fallbacks'> | undefined,
  chatId: string,
  exclude?: (accountId: string) => Promise<string | null>
) {
  const router = host.router()
  const settings = host.settings()
  if (!router || !settings) {
    return { ok: false as const, reason: 'No managed Claude accounts on this host.' }
  }
  const allowed = (await ruleSettings(host))?.allowedAccounts ?? []
  return chooseAccountTarget(
    {
      settings: () => host.settings() ?? settings,
      observations: () =>
        withFreshClaudeUsage(host.rateLimits()?.cachedAccountUsage('claude', true)),
      launchEnv: () => process.env,
      homeOf: (id) =>
        id === null ? router.systemDefaultHome() : claudeAccountPreparation(router, id).configDir,
      gate: (a, b) => ruleGate(host, a, b, allowed),
      labelOf: (id) => accountRuleLabel(host, id),
      now: host.now
    },
    {
      from,
      ...(rule ? { rule } : {}),
      ...(exclude ? { exclude } : {}),
      ...(chatId.startsWith('terminal:')
        ? {}
        : { record: host.host()?.deps.store.getRecord(chatId) ?? undefined })
    }
  )
}

/** A switch that did not happen: an event, and a line in the chat. */
export async function recordRefusal(
  host: AccountRulesHost,
  chatId: string,
  from: string | null,
  trigger: AccountSwitchTriggerKind,
  reason: string,
  refusal: string
): Promise<void> {
  const router = host.router()
  const chats = host.host()
  if (!router) {
    return
  }
  const at = host.now()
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

/** A time rule is done once it fired; other rules note when. */
export async function markRuleFired(host: AccountRulesHost, ruleId: string): Promise<void> {
  const router = host.router()
  if (!router) {
    return
  }
  const at = host.now()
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
