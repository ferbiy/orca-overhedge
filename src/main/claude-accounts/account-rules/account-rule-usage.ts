// Overhedge: usage readings the account rules fetch themselves (watched accounts, every 4 min),
// kept per host process so choosing a target sees them too, not only upstream's cache.
// See OVERHEDGE.md, "Account rules".
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  indexAccountUsageObservations,
  type AccountUsageObservations
} from '../../../shared/agent-usage/rate-limits/account-usage-observations'

const fresh = new Map<string, { limits: ProviderRateLimits; at: number }>()

export function noteFreshClaudeUsage(accountId: string, limits: ProviderRateLimits, at: number) {
  fresh.set(accountId, { limits, at })
}

export function freshClaudeUsage(
  accountId: string
): { limits: ProviderRateLimits; at: number } | undefined {
  return fresh.get(accountId)
}

/** Upstream's cached observations, with each reading replaced by a newer one of our own. */
export function withFreshClaudeUsage(
  cached: AccountUsageObservations<ProviderRateLimits> | undefined,
  own: ReadonlyMap<string, { limits: ProviderRateLimits }> = fresh
): AccountUsageObservations<ProviderRateLimits> {
  const merged = new Map(cached ?? [])
  const mine = indexAccountUsageObservations<ProviderRateLimits>(
    null,
    [...own].map(([accountId, entry]) => ({ accountId, rateLimits: entry.limits }))
  )
  for (const [key, reading] of mine) {
    const current = merged.get(key)
    if (!current || current.updatedAt < reading.updatedAt) {
      merged.set(key, reading)
    }
  }
  return merged
}

/** Test seam. */
export function resetFreshClaudeUsageForTests(): void {
  fresh.clear()
}
