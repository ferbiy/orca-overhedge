// Overhedge: pure parts of `overhedge.usage.range` (see usage-range-service.ts): cutting a usage
// store's persisted state to a day range, and splitting Claude sessions by the account folder
// they ran under.
import type { OverhedgeUsageProviderId } from '../../shared/overhedge-usage/usage-range-contract'
import { getLocalUsageDay } from '../usage/reporting/range-query/usage-calendar-range'
import { estimateCostUsd } from '../claude-usage/claude-model-pricing'
import {
  indexLedgerBySession,
  ledgerHomeForSession,
  type ClaudeAccountLedgerEntry
} from './claude-account-ledger'

/**
 * Cache layouts this build was written against. An unknown version is reported, never guessed:
 * a re-port that bumps one fails `usage-range-query.test.ts` until it is checked here.
 */
export const KNOWN_USAGE_SCHEMA_VERSIONS: Record<OverhedgeUsageProviderId, readonly number[]> = {
  claude: [6, 7],
  codex: [7],
  opencode: [7],
  muse: [2]
}

export type RangeableUsageState = {
  schemaVersion: number
  dailyAggregates: { day: string }[]
  sessions: { lastTimestamp: string }[]
}

function fieldType(value: unknown, field: string): string {
  return typeof value === 'object' && value !== null
    ? typeof Reflect.get(value, field)
    : 'undefined'
}

export function isRangeableUsageState(value: unknown): value is RangeableUsageState {
  if (fieldType(value, 'schemaVersion') !== 'number' || !value || typeof value !== 'object') {
    return false
  }
  const daily: unknown = Reflect.get(value, 'dailyAggregates')
  const sessions: unknown = Reflect.get(value, 'sessions')
  return (
    Array.isArray(daily) &&
    Array.isArray(sessions) &&
    daily.every((row) => fieldType(row, 'day') === 'string') &&
    sessions.every((row) => fieldType(row, 'lastTimestamp') === 'string')
  )
}

export function usageStateSupported(
  provider: OverhedgeUsageProviderId,
  state: unknown
): state is RangeableUsageState {
  return (
    isRangeableUsageState(state) &&
    KNOWN_USAGE_SCHEMA_VERSIONS[provider].includes(state.schemaVersion)
  )
}

/** Same day rule as upstream's ranges: daily rows by their day, sessions by their last turn's
 *  local day; both ends included. */
export function cutUsageStateToDays<State extends RangeableUsageState>(
  state: State,
  from: string,
  to: string
): State {
  return {
    ...state,
    dailyAggregates: state.dailyAggregates.filter((row) => row.day >= from && row.day <= to),
    sessions: state.sessions.filter((session) => {
      const day = getLocalUsageDay(session.lastTimestamp)
      return day !== null && day >= from && day <= to
    })
  }
}

export function earliestUsageDay(state: RangeableUsageState): string | null {
  let earliest: string | null = null
  for (const row of state.dailyAggregates) {
    if (earliest === null || row.day < earliest) {
      earliest = row.day
    }
  }
  return earliest
}

export type ClaudeAccountSession = {
  sessionId: string
  lastTimestamp: string
  model: string | null
  totalInputTokens: number
  totalOutputTokens: number
  totalCacheReadTokens: number
  totalCacheWriteTokens: number
  totalCacheWrite1hTokens: number
  locationBreakdown: readonly { worktreeId: string | null }[]
}

export type ClaudeAccountHomeRow = {
  /** The config folder; null for the Unattributed rest. */
  home: string | null
  sessions: number
  totalTokens: number
  estimatedCostUsd: number | null
}

function sessionTokens(session: ClaudeAccountSession): number {
  return (
    session.totalInputTokens +
    session.totalOutputTokens +
    session.totalCacheReadTokens +
    session.totalCacheWriteTokens
  )
}

/**
 * Claude usage per account folder for sessions that ended in the range (already cut and scoped).
 * A session counts whole under the folder the ledger last saw it in. Everything the ledger did not
 * see (sessions before recording started, or run outside Orca) is the Unattributed rest of the
 * range total, so the rows add up to the provider total.
 */
export function buildClaudeAccountRows(input: {
  sessions: readonly ClaudeAccountSession[]
  scope: 'orca' | 'all'
  ledger: readonly ClaudeAccountLedgerEntry[]
  totalTokens: number
  totalCostUsd: number | null
}): ClaudeAccountHomeRow[] {
  const bySession = indexLedgerBySession(input.ledger)
  const byHome = new Map<string, ClaudeAccountHomeRow>()
  let attributedTokens = 0
  let attributedCost = 0
  let attributedSessions = 0
  let scopedSessions = 0
  for (const session of input.sessions) {
    if (
      input.scope === 'orca' &&
      !session.locationBreakdown.some((entry) => entry.worktreeId !== null)
    ) {
      continue
    }
    scopedSessions += 1
    const home = ledgerHomeForSession(session, bySession)
    if (home === null) {
      continue
    }
    const tokens = sessionTokens(session)
    const cost = estimateCostUsd(session.model, {
      inputTokens: session.totalInputTokens,
      outputTokens: session.totalOutputTokens,
      cacheReadTokens: session.totalCacheReadTokens,
      cacheWriteTokens: session.totalCacheWriteTokens,
      cacheWrite1hTokens: session.totalCacheWrite1hTokens
    })
    const row = byHome.get(home) ?? { home, sessions: 0, totalTokens: 0, estimatedCostUsd: null }
    row.sessions += 1
    row.totalTokens += tokens
    if (cost !== null) {
      row.estimatedCostUsd = (row.estimatedCostUsd ?? 0) + cost
      attributedCost += cost
    }
    byHome.set(home, row)
    attributedTokens += tokens
    attributedSessions += 1
  }
  const rows = [...byHome.values()].sort((a, b) => b.totalTokens - a.totalTokens)
  const restTokens = Math.max(0, input.totalTokens - attributedTokens)
  const restSessions = scopedSessions - attributedSessions
  if (restTokens > 0 || restSessions > 0) {
    rows.push({
      home: null,
      sessions: restSessions,
      totalTokens: restTokens,
      estimatedCostUsd:
        input.totalCostUsd === null ? null : Math.max(0, input.totalCostUsd - attributedCost)
    })
  }
  return rows
}
