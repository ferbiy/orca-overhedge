// Overhedge: a usage rule must not move a chat onto an account already past its threshold (it
// would bounce between spent accounts every tick), and fresh usage reads of our own must count
// when a target is chosen.
import { expect, it } from 'vitest'
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  getObservedAccountUsage,
  indexAccountUsageObservations
} from '../../../shared/agent-usage/rate-limits/account-usage-observations'
import type { AccountSwitchSettings } from '../../providers/accounts/automatic-switch-reason'
import { chooseAccountTarget } from './account-rule-target'
import { withFreshClaudeUsage } from './account-rule-usage'

function reading(accountId: string, usedPercent: number, updatedAt: number): ProviderRateLimits {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: admission and the merge read only status, the windows, updatedAt and the reading slot.
  return {
    provider: 'claude',
    status: 'ok',
    updatedAt,
    session: { usedPercent, resetsAt: updatedAt + 3_600_000 },
    weekly: null,
    usageMetadata: { readingAccount: { accountId, runtime: 'host', wslDistro: null } }
  } as unknown as ProviderRateLimits
}

it('a usage rule refuses targets already over its threshold instead of bouncing', async () => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: target choice reads only the managed accounts and their order here.
  const settings = {
    claudeManagedAccounts: [{ id: 'a' }, { id: 'b' }],
    providerAccountOrder: { claude: ['a', 'b'] }
  } as unknown as AccountSwitchSettings
  const over = new Set(['a', 'b'])
  const choice = await chooseAccountTarget(
    {
      settings: () => settings,
      observations: () => new Map(),
      launchEnv: () => ({}),
      homeOf: (id) => `/profiles/${id ?? 'default'}`,
      gate: async () => ({ ok: true }),
      labelOf: (id) => id ?? 'System default',
      now: () => 0
    },
    {
      from: 'b',
      rule: { target: { kind: 'account', accountId: 'a' }, fallbacks: ['b'] },
      exclude: async (id) => (over.has(id) ? `${id}: already at 85% weekly usage` : null)
    }
  )
  expect(choice).toEqual({ ok: false, reason: 'a: already at 85% weekly usage' })
})

it("a newer reading of the rules' own replaces upstream's cached one", () => {
  const cached = indexAccountUsageObservations(null, [
    { accountId: 'a', rateLimits: reading('a', 40, 1_000) },
    { accountId: 'b', rateLimits: reading('b', 30, 5_000) }
  ])
  const merged = withFreshClaudeUsage(
    cached,
    new Map([
      ['a', { limits: reading('a', 100, 2_000) }],
      ['b', { limits: reading('b', 90, 4_000) }]
    ])
  )
  const used = (id: string) =>
    getObservedAccountUsage(merged, { accountId: id, runtime: 'host', wslDistro: null })?.session
      ?.usedPercent ?? null
  expect([used('a'), used('b')]).toEqual([100, 30])
})
