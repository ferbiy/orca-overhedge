import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  KNOWN_USAGE_SCHEMA_VERSIONS,
  buildClaudeAccountRows,
  cutUsageStateToDays,
  earliestUsageDay,
  usageStateSupported,
  type ClaudeAccountSession
} from './usage-range-query'
import type { ClaudeAccountLedgerEntry } from './claude-account-ledger'

const local = (day: string, hour = 12): string =>
  new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString()

const state = {
  schemaVersion: 7,
  dailyAggregates: [{ day: '2026-11-01' }, { day: '2026-11-15' }, { day: '2026-12-02' }],
  sessions: [
    { lastTimestamp: local('2026-10-31') },
    { lastTimestamp: local('2026-11-15') },
    { lastTimestamp: 'not a date' }
  ]
}

describe('cutUsageStateToDays', () => {
  it('keeps daily rows and sessions whose local day is inside the range, both ends included', () => {
    const cut = cutUsageStateToDays(state, '2026-11-01', '2026-11-15')
    expect(cut.dailyAggregates.map((row) => row.day)).toEqual(['2026-11-01', '2026-11-15'])
    expect(cut.sessions).toHaveLength(1)
    expect(cut.schemaVersion).toBe(7)
    expect(state.dailyAggregates).toHaveLength(3)
  })

  it('finds the earliest day of data', () => {
    expect(earliestUsageDay(state)).toBe('2026-11-01')
    expect(earliestUsageDay({ ...state, dailyAggregates: [] })).toBeNull()
  })
})

describe('usageStateSupported', () => {
  it('accepts known cache layouts and refuses unknown versions or shapes', () => {
    expect(usageStateSupported('claude', state)).toBe(true)
    expect(usageStateSupported('claude', { ...state, schemaVersion: 8 })).toBe(false)
    expect(usageStateSupported('codex', { ...state, sessions: [{}] })).toBe(false)
    expect(usageStateSupported('muse', null)).toBe(false)
  })

  // A re-port that bumps a store's cache schema must be looked at here before the range view reads it.
  it("knows every store's current schema version", () => {
    const version = (file: string, pattern: RegExp): number => {
      const match = readFileSync(join(process.cwd(), file), 'utf8').match(pattern)
      if (!match) {
        throw new Error(`No schema version in ${file}`)
      }
      return Number(match[1])
    }
    expect(KNOWN_USAGE_SCHEMA_VERSIONS.claude).toContain(
      version('src/main/claude-usage/store.ts', /const SCHEMA_VERSION = (\d+)/)
    )
    expect(KNOWN_USAGE_SCHEMA_VERSIONS.codex).toContain(
      version('src/main/codex-usage/codex-usage-provider.ts', /CODEX_USAGE_SCHEMA_VERSION = (\d+)/)
    )
    expect(KNOWN_USAGE_SCHEMA_VERSIONS.opencode).toContain(
      version(
        'src/main/opencode-usage/persisted-state-normalization.ts',
        /const SCHEMA_VERSION = (\d+)/
      )
    )
    expect(KNOWN_USAGE_SCHEMA_VERSIONS.muse).toContain(
      version('src/main/muse-usage/muse-usage-provider.ts', /MUSE_USAGE_SCHEMA_VERSION = (\d+)/)
    )
  })
})

describe('buildClaudeAccountRows', () => {
  const session = (
    sessionId: string,
    tokens: number,
    orca = true,
    model: string | null = 'claude-opus-5-5'
  ): ClaudeAccountSession => ({
    sessionId,
    lastTimestamp: local('2026-12-01'),
    model,
    totalInputTokens: 0,
    totalOutputTokens: tokens,
    totalCacheReadTokens: 0,
    totalCacheWriteTokens: 0,
    totalCacheWrite1hTokens: 0,
    locationBreakdown: [{ worktreeId: orca ? 'wt' : null }]
  })
  const seen = (id: string, home: string): ClaudeAccountLedgerEntry => ({
    id,
    file: null,
    home,
    firstSeenAt: 0,
    lastSeenAt: 0
  })

  it('splits sessions by the folder they ran under and leaves the rest Unattributed', () => {
    const rows = buildClaudeAccountRows({
      sessions: [session('a', 1_000_000), session('b', 3_000_000), session('c', 500_000)],
      scope: 'orca',
      ledger: [seen('a', '/work'), seen('b', '/team')],
      totalTokens: 6_000_000,
      totalCostUsd: 100
    })
    expect(rows.map((row) => [row.home, row.sessions, row.totalTokens])).toEqual([
      ['/team', 1, 3_000_000],
      ['/work', 1, 1_000_000],
      [null, 1, 2_000_000]
    ])
    // Output at $20/M for Opus 5.5.
    expect(rows[0].estimatedCostUsd).toBeCloseTo(60)
    expect(rows[2].estimatedCostUsd).toBeCloseTo(100 - 80)
  })

  it('respects the Orca-workspaces scope and never makes the rest negative', () => {
    const rows = buildClaudeAccountRows({
      sessions: [session('a', 5_000_000), session('outside', 9_000_000, false)],
      scope: 'orca',
      ledger: [seen('a', '/work'), seen('outside', '/work')],
      totalTokens: 1_000_000,
      totalCostUsd: null
    })
    expect(rows).toEqual([
      { home: '/work', sessions: 1, totalTokens: 5_000_000, estimatedCostUsd: 100 }
    ])
  })

  it('keeps an unpriced model out of the account cost', () => {
    const rows = buildClaudeAccountRows({
      sessions: [session('a', 1_000_000, true, 'some-proxy-model')],
      scope: 'all',
      ledger: [seen('a', '/work')],
      totalTokens: 1_000_000,
      totalCostUsd: null
    })
    expect(rows).toEqual([
      { home: '/work', sessions: 1, totalTokens: 1_000_000, estimatedCostUsd: null }
    ])
  })
})
