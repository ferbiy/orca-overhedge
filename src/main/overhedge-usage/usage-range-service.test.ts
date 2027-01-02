import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { answerOverhedgeUsageRange } from './usage-range-service'
import { CLAUDE_ACCOUNT_LEDGER_FILE } from './claude-account-ledger'

type FakeState = {
  schemaVersion: number
  dailyAggregates: { day: string; tokens: number }[]
  sessions: Record<string, unknown>[]
}

/** Stands in for an upstream store: getSnapshot reads `this.state` synchronously. */
class FakeStore {
  refresh = vi.fn(async () => {})
  constructor(protected state: FakeState) {}
  whenLoaded(): Promise<void> {
    return Promise.resolve()
  }
  getSnapshot(scope: string, range: string) {
    return {
      scanState: { enabled: true, isScanning: false, lastScanCompletedAt: 1 },
      summary: {
        scope,
        range,
        inputTokens: 0,
        outputTokens: this.state.dailyAggregates.reduce((sum, row) => sum + row.tokens, 0),
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        estimatedCostUsd: null
      },
      daily: this.state.dailyAggregates.map((row) => ({ day: row.day })),
      modelBreakdown: [],
      recentSessions: []
    }
  }
  realState(): FakeState {
    return this.state
  }
}

const day = (value: string, tokens: number) => ({ day: value, tokens })
const local = (value: string) => new Date(`${value}T12:00:00`).toISOString()

function stores(claudeVersion = 7) {
  const claude = new FakeStore({
    schemaVersion: claudeVersion,
    dailyAggregates: [day('2026-11-01', 10), day('2026-12-01', 5)],
    sessions: [
      {
        sessionId: 's1',
        lastTimestamp: local('2026-12-01'),
        model: null,
        totalInputTokens: 0,
        totalOutputTokens: 5,
        totalCacheReadTokens: 0,
        totalCacheWriteTokens: 0,
        totalCacheWrite1hTokens: 0,
        locationBreakdown: [{ worktreeId: 'wt' }]
      }
    ]
  })
  const empty = (schemaVersion: number) =>
    new FakeStore({ schemaVersion, dailyAggregates: [], sessions: [] })
  return {
    claude,
    all: { claudeUsage: claude, codexUsage: empty(7), openCodeUsage: empty(7), museUsage: empty(2) }
  }
}

describe('answerOverhedgeUsageRange', () => {
  it("answers from the store's own snapshot over the range and restores its state", async () => {
    const { claude, all } = stores()
    const before = claude.realState()
    const dir = mkdtempSync(join(tmpdir(), 'oh-usage-'))
    writeFileSync(
      join(dir, CLAUDE_ACCOUNT_LEDGER_FILE),
      JSON.stringify({
        version: 1,
        startedAt: 42,
        entries: [{ id: 's1', file: null, home: '/work', firstSeenAt: 0, lastSeenAt: 0 }]
      })
    )
    const answer = await answerOverhedgeUsageRange(all, dir, {
      from: '2026-11-15',
      to: '2026-12-02',
      scope: 'orca',
      refresh: true
    })
    const range = answer.providers.find((provider) => provider.id === 'claude')
    expect(range).toMatchObject({ status: 'ok', earliestDay: '2026-11-01' })
    expect(range?.summary).toMatchObject({ range: 'all', scope: 'orca', outputTokens: 5 })
    expect(range?.daily).toEqual([{ day: '2026-12-01' }])
    expect(claude.realState()).toBe(before)
    expect(claude.refresh).toHaveBeenCalledWith(false)
    expect(answer.claudeAccounts).toEqual({
      rows: [{ home: '/work', sessions: 1, totalTokens: 5, estimatedCostUsd: null }],
      trackedSince: 42
    })
  })

  it('reports an unknown cache layout instead of reading it', async () => {
    const { all } = stores(99)
    const answer = await answerOverhedgeUsageRange(all, '/nonexistent', {
      from: '2026-11-01',
      to: '2026-12-02',
      scope: 'all'
    })
    expect(answer.providers.find((provider) => provider.id === 'claude')?.status).toBe(
      'unsupported-schema'
    )
    expect(answer.claudeAccounts).toBeNull()
  })

  it('rejects a malformed range', async () => {
    const { all } = stores()
    await expect(
      answerOverhedgeUsageRange(all, '/x', { from: 'yesterday', to: '2026-12-02', scope: 'all' })
    ).rejects.toThrow()
  })
})
