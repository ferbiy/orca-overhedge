// Overhedge: which account a chat moves to. A rule's named accounts are tried in order (target,
// then its fallbacks); `next` walks the host's account order after the chat's account. Every
// candidate must pass the switch gate (hooks, allow-list) and upstream's own checks for an
// automatic switch: not paused, signed in, not spent. See OVERHEDGE.md, "Account rules".
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import type { AccountRule } from '../../../shared/claude-accounts/claude-account-rules'
import { normalizeProviderAccountOrder } from '../../../shared/agent-accounts/provider-account-order'
import { accountsAfterInOrder } from '../../../shared/agent-accounts/next-account-in-order'
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { AccountUsageObservations } from '../../../shared/agent-usage/rate-limits/account-usage-observations'
import { resolveNextHostAccount } from '../../providers/accounts/next-account-resolution'
import type {
  AccountSwitchSettings,
  AutomaticAccountSwitchSkipReason
} from '../../providers/accounts/automatic-switch-reason'
import type { AccountSwitchGateResult } from './account-switch-gate'

export type AccountTargetPorts = {
  settings: () => AccountSwitchSettings
  /** Usage readings for admission: upstream's cache plus the rules' own fresher reads. */
  observations: () => AccountUsageObservations<ProviderRateLimits>
  launchEnv: () => NodeJS.ProcessEnv
  homeOf: (accountId: string | null) => string
  gate: (from: string | null, to: string) => Promise<AccountSwitchGateResult>
  labelOf: (accountId: string | null) => string
  now: () => number
}

export type AccountTargetChoice = { ok: true; accountId: string } | { ok: false; reason: string }

const SKIP_WORDS: Record<AutomaticAccountSwitchSkipReason, string> = {
  'no-other-account': 'there is no other account',
  'all-cooling-down': 'it is at its usage limit',
  'all-paused': 'it is paused',
  'not-signed-in': 'it is not signed in',
  'could-not-check': 'Orca could not check it',
  'history-cannot-move': 'the chat history cannot move to it',
  'stays-on-profile': 'the chat stays on its profile'
}

async function admits(
  ports: AccountTargetPorts,
  from: string | null,
  roster: readonly { id: string }[],
  record: AgentSessionRecord | undefined
): Promise<{ id: string } | { reason: AutomaticAccountSwitchSkipReason }> {
  const settings = ports.settings()
  const ids = new Set(roster.map((account) => account.id))
  const claudeManagedAccounts = (settings.claudeManagedAccounts ?? []).filter(
    (account) => ids.has(account.id) || account.id === from
  )
  const resolved = await resolveNextHostAccount({
    provider: 'claude',
    settings: {
      ...settings,
      claudeManagedAccounts,
      providerAccountOrder: {
        ...settings.providerAccountOrder,
        claude: [...(from ? [from] : []), ...roster.map((account) => account.id)]
      }
    },
    observations: ports.observations(),
    cooldowns: settings.accountCooldowns?.claude,
    launchEnv: ports.launchEnv(),
    activeAccount: { id: from, home: ports.homeOf(from) },
    affectedChats: record ? [{ record }] : [],
    skipHistoryCheck: true,
    now: ports.now()
  })
  return 'candidate' in resolved ? { id: resolved.candidate.id } : { reason: resolved.reason }
}

export async function chooseAccountTarget(
  ports: AccountTargetPorts,
  input: {
    from: string | null
    rule?: Pick<AccountRule, 'target' | 'fallbacks'>
    record?: AgentSessionRecord
    /** Why an account may not take the chat for this trigger (a usage rule: already over its
     *  threshold), else null. Keeps a usage rule from bouncing between spent accounts. */
    exclude?: (accountId: string) => Promise<string | null>
  }
): Promise<AccountTargetChoice> {
  const { from, rule, record, exclude } = input
  const settings = ports.settings()
  const saved = settings.claudeManagedAccounts ?? []
  const known = new Set(saved.map((account) => account.id))
  const refusals: string[] = []
  const named = [
    ...(rule?.target.kind === 'account' ? [rule.target.accountId] : []),
    ...(rule?.fallbacks ?? [])
  ].filter((id, index, all) => all.indexOf(id) === index && id !== from)
  for (const id of named) {
    if (!known.has(id)) {
      refusals.push(`${id}: no such account on this host`)
      continue
    }
    const excluded = exclude ? await exclude(id) : null
    if (excluded) {
      refusals.push(excluded)
      continue
    }
    const gate = await ports.gate(from, id)
    if (!gate.ok) {
      refusals.push(gate.reason)
      continue
    }
    const admitted = await admits(ports, from, [{ id }], record)
    if ('id' in admitted) {
      return { ok: true, accountId: admitted.id }
    }
    refusals.push(`${ports.labelOf(id)}: ${SKIP_WORDS[admitted.reason]}`)
  }
  if (rule && rule.target.kind === 'account') {
    return { ok: false, reason: refusals.join('; ') || 'no account named by the rule can take it' }
  }
  const ordered = accountsAfterInOrder(
    normalizeProviderAccountOrder(saved, settings.providerAccountOrder?.claude),
    from
  ).filter((account) => !named.includes(account.id))
  const open: { id: string }[] = []
  for (const account of ordered) {
    const excluded = exclude ? await exclude(account.id) : null
    if (excluded) {
      refusals.push(excluded)
      continue
    }
    const gate = await ports.gate(from, account.id)
    if (gate.ok) {
      open.push(account)
    } else {
      refusals.push(gate.reason)
    }
  }
  if (open.length === 0) {
    return {
      ok: false,
      reason: refusals.join('; ') || SKIP_WORDS['no-other-account']
    }
  }
  const admitted = await admits(ports, from, open, record)
  if ('id' in admitted) {
    return { ok: true, accountId: admitted.id }
  }
  const why =
    admitted.reason === 'no-other-account'
      ? 'no other account can take it'
      : `every other account is unavailable (${SKIP_WORDS[admitted.reason].replace(/^it is /, '')})`
  return { ok: false, reason: [why, ...refusals].join('; ') }
}
