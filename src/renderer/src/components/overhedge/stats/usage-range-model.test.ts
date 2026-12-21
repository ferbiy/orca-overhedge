import { describe, expect, it } from 'vitest'
import { buildUsageRangeView, formatShare, type UsageRangeHostAnswer } from './usage-range-model'
import { sampleAccount, sampleRangeResult } from './usage-range-sample.test-fixture'

const ok = (
  key: string,
  name: string,
  result: ReturnType<typeof sampleRangeResult>
): UsageRangeHostAnswer => ({
  key,
  name,
  state: 'ok',
  result
})

describe('buildUsageRangeView', () => {
  it('adds hosts up and counts a runtime reached twice once', () => {
    const mac = sampleRangeResult({ hostId: 'rt-mac', claudePerDay: 100, codexPerDay: 0 })
    const server = sampleRangeResult({ hostId: 'rt-server', claudePerDay: 1_000, codexPerDay: 10 })
    const view = buildUsageRangeView([
      ok('local', 'This computer', mac),
      ok('environment:a', 'orca-ide', server),
      ok('environment:b', 'orca-ide (SSH)', server),
      { key: 'environment:c', name: 'laptop', state: 'offline' },
      { key: 'environment:d', name: 'old box', state: 'too-old' }
    ])
    const one = buildUsageRangeView([ok('local', 'This computer', mac)])
    const two = buildUsageRangeView([ok('environment:a', 'orca-ide', server)])
    expect(view.totalTokens).toBe(one.totalTokens + two.totalTokens)
    expect(view.sessions).toBe(one.sessions + two.sessions)
    expect(view.estimatedCostUsd).toBeCloseTo(
      (one.estimatedCostUsd ?? 0) + (two.estimatedCostUsd ?? 0)
    )
    expect(view.hosts.map((host) => host.name)).toEqual(['orca-ide', 'This computer'])
    expect(view.notCounted).toEqual([
      { key: 'environment:b', name: 'orca-ide (SSH)', reason: 'duplicate', sameAs: 'orca-ide' },
      { key: 'environment:c', name: 'laptop', reason: 'offline' },
      { key: 'environment:d', name: 'old box', reason: 'too-old' }
    ])
    const day = '2026-12-02'
    expect(view.daily.get(day)).toBe((one.daily.get(day) ?? 0) + (two.daily.get(day) ?? 0))
    expect(view.earliestDay).toBe('2026-07-11')
  })

  it('keeps cost unknown only when no host priced anything, and lists unpriced models', () => {
    const view = buildUsageRangeView([
      ok(
        'local',
        'A',
        sampleRangeResult({
          hostId: 'a',
          claudeCostPerDay: null,
          codexCostPerDay: null,
          unpricedCodexModel: 'codex-auto-review'
        })
      ),
      ok(
        'b',
        'B',
        sampleRangeResult({
          hostId: 'b',
          claudeCostPerDay: null,
          codexCostPerDay: null,
          unpricedCodexModel: 'codex-auto-review'
        })
      )
    ])
    expect(view.estimatedCostUsd).toBeNull()
    expect(view.unpriced).toContainEqual({
      provider: 'codex',
      model: 'codex-auto-review',
      tokens: 102_000_000
    })
  })

  it('merges a subscription seen on two computers and keeps one Unattributed row last', () => {
    const work = (tokens: number) => sampleAccount('managed', 'work@example.com', tokens, 2, 10)
    const view = buildUsageRangeView([
      ok(
        'local',
        'Mac',
        sampleRangeResult({
          hostId: 'mac',
          accounts: [
            work(100),
            sampleAccount('system', 'System default', 50, 1, 5),
            sampleAccount('unattributed', null, 30, 3, 3)
          ],
          accountsSince: 2_000
        })
      ),
      ok(
        'srv',
        'orca-ide',
        sampleRangeResult({
          hostId: 'srv',
          accounts: [
            work(400),
            sampleAccount('system', 'System default', 70, 1, 7),
            sampleAccount('unattributed', null, 20, 1, null)
          ],
          accountsSince: 1_000
        })
      )
    ])
    expect(
      view.accounts?.map((row) => [
        row.kind,
        row.label,
        row.hostNames,
        row.totalTokens,
        row.estimatedCostUsd
      ])
    ).toEqual([
      ['managed', 'work@example.com', ['Mac', 'orca-ide'], 500, 20],
      ['system', 'System default', ['orca-ide'], 70, 7],
      ['system', 'System default', ['Mac'], 50, 5],
      ['unattributed', null, ['Mac', 'orca-ide'], 50, 3]
    ])
    expect(view.accountsTrackedSince).toBe(1_000)
  })

  it('reads cache share as cache reads over all input, never rounded up to 100%', () => {
    const view = buildUsageRangeView([
      ok('local', 'Mac', sampleRangeResult({ hostId: 'mac', codexPerDay: 0 }))
    ])
    expect(view.cacheReadShare).toBeGreaterThan(0.9)
    expect(view.cacheReadShare).toBeLessThan(1)
    expect(formatShare(0.99996)).toBe('99.9%')
    expect(formatShare(1)).toBe('100.0%')
    expect(formatShare(null)).toBe('n/a')
  })

  it('shows nothing counted while every host is still answering', () => {
    const view = buildUsageRangeView([{ key: 'local', name: 'Mac', state: 'loading' }])
    expect(view.totalTokens).toBe(0)
    expect(view.accounts).toBeNull()
    expect(view.notCounted).toEqual([{ key: 'local', name: 'Mac', reason: 'loading' }])
  })
})
