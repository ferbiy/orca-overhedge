// Overhedge: synthetic `overhedge.usage.range` answers for tests and component fixtures. Made-up
// numbers, hosts and accounts only.
import {
  shiftUsageDay,
  type OverhedgeUsageAccountRow,
  type OverhedgeUsageRangeResult
} from '../../../../../shared/overhedge-usage/usage-range-contract'

export type SampleHost = {
  hostId: string
  to?: string
  days?: number
  /** Claude tokens per day (all output, for simple sums). */
  claudePerDay?: number
  codexPerDay?: number
  claudeCostPerDay?: number | null
  codexCostPerDay?: number | null
  unpricedCodexModel?: string
  scanning?: boolean
  accounts?: OverhedgeUsageAccountRow[] | null
  accountsSince?: number | null
  topProject?: string
}

function wave(index: number): number {
  return 0.35 + 0.65 * Math.abs(Math.sin(index * 0.9))
}

export function sampleRangeResult(host: SampleHost): OverhedgeUsageRangeResult {
  const to = host.to ?? '2026-12-02'
  const days = host.days ?? 30
  const from = shiftUsageDay(to, -(days - 1))
  const claudePerDay = host.claudePerDay ?? 500_000_000
  const codexPerDay = host.codexPerDay ?? 120_000_000
  const dayList = Array.from({ length: days }, (_, index) => shiftUsageDay(from, index))
  // Idle weekends-ish: every 7th day has nothing.
  const claudeDaily = dayList
    .map((day, index) => ({
      day,
      total: index % 7 === 5 ? 0 : Math.round(claudePerDay * wave(index))
    }))
    .filter((entry) => entry.total > 0)
  const codexDaily = dayList
    .map((day, index) => ({
      day,
      total: index % 7 === 6 ? 0 : Math.round(codexPerDay * wave(index + 3))
    }))
    .filter((entry) => entry.total > 0)
  const claudeTotal = claudeDaily.reduce((sum, entry) => sum + entry.total, 0)
  const codexTotal = codexDaily.reduce((sum, entry) => sum + entry.total, 0)
  const claudeCost =
    host.claudeCostPerDay === null ? null : (host.claudeCostPerDay ?? 210) * claudeDaily.length
  const codexCost =
    host.codexCostPerDay === null ? null : (host.codexCostPerDay ?? 65) * codexDaily.length
  const scanState = (enabled: boolean, key: string) => ({
    enabled,
    isScanning: host.scanning ?? false,
    lastScanStartedAt: Date.parse('2026-12-02T09:40:00'),
    lastScanCompletedAt: Date.parse('2026-12-02T09:41:00'),
    lastScanError: null,
    [key]: enabled
  })
  return {
    version: 1,
    hostId: host.hostId,
    from,
    to,
    scope: 'orca',
    generatedAt: Date.parse('2026-12-02T09:42:00'),
    providers: [
      {
        id: 'claude',
        status: 'ok',
        scanState: scanState(true, 'hasAnyClaudeData'),
        summary: {
          sessions: Math.round(claudeTotal / 70_000_000),
          turns: Math.round(claudeTotal / 900_000),
          inputTokens: Math.round(claudeTotal * 0.0004),
          outputTokens: Math.round(claudeTotal * 0.006),
          cacheReadTokens: Math.round(claudeTotal * 0.95),
          cacheWriteTokens:
            claudeTotal -
            Math.round(claudeTotal * 0.0004) -
            Math.round(claudeTotal * 0.006) -
            Math.round(claudeTotal * 0.95),
          estimatedCostUsd: claudeCost,
          hasUnpricedModels: false,
          topModel: 'claude-opus-5-5',
          topProject: host.topProject ?? 'maestro',
          hasAnyClaudeData: claudeTotal > 0
        },
        daily: claudeDaily.map((entry) => ({
          day: entry.day,
          inputTokens: 0,
          outputTokens: entry.total,
          cacheReadTokens: 0,
          cacheWriteTokens: 0
        })),
        modelBreakdown: [],
        earliestDay: '2026-08-19'
      },
      {
        id: 'codex',
        status: 'ok',
        scanState: scanState(codexPerDay > 0, 'hasAnyCodexData'),
        summary: {
          sessions: Math.round(codexTotal / 7_000_000),
          events: Math.round(codexTotal / 200_000),
          inputTokens: Math.round(codexTotal * 0.97),
          cachedInputTokens: Math.round(codexTotal * 0.9),
          outputTokens: codexTotal - Math.round(codexTotal * 0.97),
          reasoningOutputTokens: Math.round(codexTotal * 0.01),
          totalTokens: codexTotal,
          estimatedCostUsd: codexCost,
          hasUnpricedModels: !!host.unpricedCodexModel,
          topModel: 'gpt-6.1-sol',
          topProject: host.topProject ?? 'maestro',
          hasAnyCodexData: codexTotal > 0
        },
        daily: codexDaily.map((entry) => ({
          day: entry.day,
          inputTokens: entry.total,
          cachedInputTokens: Math.round(entry.total * 0.9),
          outputTokens: 0,
          reasoningOutputTokens: 0,
          totalTokens: entry.total
        })),
        modelBreakdown: host.unpricedCodexModel
          ? [
              {
                key: 'gpt-6.1-sol',
                label: 'gpt-6.1-sol',
                totalTokens: codexTotal - 51_000_000,
                estimatedCostUsd: codexCost
              },
              {
                key: host.unpricedCodexModel,
                label: host.unpricedCodexModel,
                totalTokens: 51_000_000,
                estimatedCostUsd: null
              }
            ]
          : [],
        earliestDay: '2026-07-11'
      },
      {
        id: 'opencode',
        status: 'ok',
        scanState: scanState(false, 'hasAnyOpenCodeData'),
        summary: null,
        daily: [],
        modelBreakdown: [],
        earliestDay: null
      },
      {
        id: 'muse',
        status: 'ok',
        scanState: scanState(false, 'hasAnyMuseData'),
        summary: null,
        daily: [],
        modelBreakdown: [],
        earliestDay: null
      }
    ],
    accounts:
      host.accounts === null
        ? null
        : {
            provider: 'claude',
            rows: host.accounts ?? [],
            trackedSince: host.accountsSince ?? Date.parse('2026-11-25T08:00:00')
          }
  }
}

export function sampleAccount(
  kind: OverhedgeUsageAccountRow['kind'],
  label: string | null,
  totalTokens: number,
  sessions: number,
  estimatedCostUsd: number | null
): OverhedgeUsageAccountRow {
  return {
    kind,
    accountId: kind === 'managed' ? `id-${label}` : null,
    label,
    sessions,
    totalTokens,
    estimatedCostUsd
  }
}
