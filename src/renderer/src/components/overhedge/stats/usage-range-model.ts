// Overhedge: what the Stats & Usage overview shows for one host or for all computers, from each
// host's `overhedge.usage.range` answer. Per-host numbers come from upstream's own normalization
// (`buildUsageOverview`); this file only adds them up, drops a host reached twice, and merges
// accounts. Pure; see usage-range-model.test.ts.
import type {
  OverhedgeUsageAccountKind,
  OverhedgeUsageAccountRow,
  OverhedgeUsageProviderId,
  OverhedgeUsageProviderRange,
  OverhedgeUsageRangeResult
} from '../../../../../shared/overhedge-usage/usage-range-contract'
import { buildUsageOverview } from '../../stats/usage-overview-model'
import type { UsageOverviewInput } from '../../stats/usage-overview-types'

export type UsageRangeHostAnswer =
  | { key: string; name: string; state: 'ok'; result: OverhedgeUsageRangeResult }
  | {
      key: string
      name: string
      state: 'loading' | 'offline' | 'too-old' | 'error'
      message?: string
    }

export type UsageRangeProviderRow = {
  id: OverhedgeUsageProviderId
  enabled: boolean
  isScanning: boolean
  unsupported: boolean
  totalTokens: number
  sessions: number
  estimatedCostUsd: number | null
  topModel: string | null
  topProject: string | null
}

export type UsageRangeHostRow = {
  key: string
  name: string
  totalTokens: number
  sessions: number
  estimatedCostUsd: number | null
  lastUpdatedAt: number | null
  isScanning: boolean
}

export type UsageRangeNotCounted = {
  key: string
  name: string
  reason: 'loading' | 'offline' | 'too-old' | 'error' | 'duplicate'
  /** For `duplicate`: the host name already counted under the same runtime. */
  sameAs?: string
}

export type UsageRangeAccountRow = {
  key: string
  kind: OverhedgeUsageAccountKind
  label: string | null
  hostNames: string[]
  sessions: number
  totalTokens: number
  estimatedCostUsd: number | null
}

export type UsageRangeView = {
  totalTokens: number
  newInputTokens: number
  outputTokens: number
  cacheTokens: number
  cacheReadTokens: number
  sessions: number
  estimatedCostUsd: number | null
  hasPartialCost: boolean
  activeDays: number
  /** Cache reads ÷ all input (new + cache reads + cache writes); null without input. */
  cacheReadShare: number | null
  providers: UsageRangeProviderRow[]
  daily: Map<string, number>
  unpriced: { provider: OverhedgeUsageProviderId; model: string; tokens: number }[]
  hosts: UsageRangeHostRow[]
  notCounted: UsageRangeNotCounted[]
  accounts: UsageRangeAccountRow[] | null
  accountsTrackedSince: number | null
  earliestDay: string | null
  lastUpdatedAt: number | null
}

const PROVIDERS: readonly OverhedgeUsageProviderId[] = ['claude', 'codex', 'opencode', 'muse']

function num(row: Record<string, unknown> | null | undefined, key: string): number {
  const value = row?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function addCost(left: number | null, right: number | null): number | null {
  return left === null && right === null ? null : (left ?? 0) + (right ?? 0)
}

function providerInput(range: OverhedgeUsageProviderRange | undefined) {
  return {
    scanState: range?.status === 'ok' ? range.scanState : null,
    summary: range?.status === 'ok' ? range.summary : null,
    daily: range?.status === 'ok' ? range.daily : []
  }
}

function breakdownTokens(id: OverhedgeUsageProviderId, row: Record<string, unknown>): number {
  return id === 'claude'
    ? num(row, 'inputTokens') +
        num(row, 'outputTokens') +
        num(row, 'cacheReadTokens') +
        num(row, 'cacheWriteTokens')
    : num(row, 'totalTokens')
}

/** One host's answer in overview terms, using upstream's normalization of each provider. */
export function summarizeHostUsage(result: OverhedgeUsageRangeResult) {
  const byId = new Map(result.providers.map((provider) => [provider.id, provider]))
  const raw = {
    claude: providerInput(byId.get('claude')),
    codex: providerInput(byId.get('codex')),
    opencode: providerInput(byId.get('opencode')),
    muse: providerInput(byId.get('muse'))
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Each provider range carries that provider's own upstream snapshot shapes.
  const input = raw as unknown as UsageOverviewInput
  const overview = buildUsageOverview(input)
  const claudeSummary = byId.get('claude')?.summary
  const cacheReadTokens = overview.providers.reduce(
    (sum, provider) =>
      sum +
      (provider.id === 'claude' ? num(claudeSummary, 'cacheReadTokens') : provider.cacheTokens),
    0
  )
  const unpriced: UsageRangeView['unpriced'] = []
  for (const provider of result.providers) {
    if (provider.status !== 'ok' || provider.id === 'muse') {
      continue
    }
    for (const row of provider.modelBreakdown) {
      const tokens = breakdownTokens(provider.id, row)
      if (row.estimatedCostUsd === null && tokens > 0) {
        const label = typeof row.label === 'string' && row.label ? row.label : 'unknown model'
        unpriced.push({ provider: provider.id, model: label, tokens })
      }
    }
  }
  const earliest = result.providers
    .map((provider) => provider.earliestDay)
    .filter((day): day is string => !!day)
    .sort()[0]
  return { overview, cacheReadTokens, unpriced, earliestDay: earliest ?? null, byId }
}

function mergeAccountRow(
  merged: Map<string, UsageRangeAccountRow>,
  hostName: string,
  hostId: string,
  row: OverhedgeUsageAccountRow
): void {
  // The same subscription signed in on two computers is one account; "System default" is not.
  const key =
    row.kind === 'managed'
      ? `account:${row.label ?? row.accountId ?? ''}`
      : row.kind === 'unattributed'
        ? 'unattributed'
        : `${row.kind}:${hostId}:${row.label ?? ''}`
  const existing = merged.get(key)
  if (existing) {
    existing.sessions += row.sessions
    existing.totalTokens += row.totalTokens
    existing.estimatedCostUsd = addCost(existing.estimatedCostUsd, row.estimatedCostUsd)
    if (!existing.hostNames.includes(hostName)) {
      existing.hostNames.push(hostName)
    }
    return
  }
  merged.set(key, {
    key,
    kind: row.kind,
    label: row.label,
    hostNames: [hostName],
    sessions: row.sessions,
    totalTokens: row.totalTokens,
    estimatedCostUsd: row.estimatedCostUsd
  })
}

/** Adds up every counted host. The first answer of a runtime counts; a later one is "duplicate". */
export function buildUsageRangeView(answers: readonly UsageRangeHostAnswer[]): UsageRangeView {
  const view: UsageRangeView = {
    totalTokens: 0,
    newInputTokens: 0,
    outputTokens: 0,
    cacheTokens: 0,
    cacheReadTokens: 0,
    sessions: 0,
    estimatedCostUsd: null,
    hasPartialCost: false,
    activeDays: 0,
    cacheReadShare: null,
    providers: PROVIDERS.map((id) => ({
      id,
      enabled: false,
      isScanning: false,
      unsupported: false,
      totalTokens: 0,
      sessions: 0,
      estimatedCostUsd: null,
      topModel: null,
      topProject: null
    })),
    daily: new Map(),
    unpriced: [],
    hosts: [],
    notCounted: [],
    accounts: null,
    accountsTrackedSince: null,
    earliestDay: null,
    lastUpdatedAt: null
  }
  const counted = new Map<string, string>()
  const accounts = new Map<string, UsageRangeAccountRow>()
  let anyAccounts = false
  for (const answer of answers) {
    if (answer.state !== 'ok') {
      view.notCounted.push({ key: answer.key, name: answer.name, reason: answer.state })
      continue
    }
    const sameAs = counted.get(answer.result.hostId)
    if (sameAs !== undefined) {
      view.notCounted.push({ key: answer.key, name: answer.name, reason: 'duplicate', sameAs })
      continue
    }
    counted.set(answer.result.hostId, answer.name)
    const { overview, cacheReadTokens, unpriced, earliestDay, byId } = summarizeHostUsage(
      answer.result
    )
    view.totalTokens += overview.totalTokens
    view.newInputTokens += overview.newInputTokens
    view.outputTokens += overview.outputTokens
    view.cacheTokens += overview.cacheTokens
    view.cacheReadTokens += cacheReadTokens
    view.sessions += overview.sessions
    view.estimatedCostUsd = addCost(view.estimatedCostUsd, overview.estimatedCostUsd)
    view.hasPartialCost ||= overview.hasPartialCost
    for (const point of overview.daily) {
      view.daily.set(point.day, (view.daily.get(point.day) ?? 0) + point.totalTokens)
    }
    for (const item of unpriced) {
      const same = view.unpriced.find((u) => u.provider === item.provider && u.model === item.model)
      if (same) {
        same.tokens += item.tokens
      } else {
        view.unpriced.push({ ...item })
      }
    }
    for (const provider of overview.providers) {
      const row = view.providers.find((candidate) => candidate.id === provider.id)
      if (!row) {
        continue
      }
      row.enabled ||= provider.enabled
      row.isScanning ||= provider.isScanning
      row.unsupported ||= byId.get(provider.id)?.status === 'unsupported-schema'
      // The biggest host's top model and project stand for the sum.
      if (provider.totalTokens > row.totalTokens || row.topModel === null) {
        row.topModel = provider.topModel ?? row.topModel
        row.topProject = provider.topProject ?? row.topProject
      }
      row.totalTokens += provider.totalTokens
      row.sessions += provider.sessions
      row.estimatedCostUsd = addCost(row.estimatedCostUsd, provider.estimatedCostUsd)
    }
    if (earliestDay && (!view.earliestDay || earliestDay < view.earliestDay)) {
      view.earliestDay = earliestDay
    }
    if (
      overview.lastUpdatedAt &&
      (!view.lastUpdatedAt || overview.lastUpdatedAt > view.lastUpdatedAt)
    ) {
      view.lastUpdatedAt = overview.lastUpdatedAt
    }
    view.hosts.push({
      key: answer.key,
      name: answer.name,
      totalTokens: overview.totalTokens,
      sessions: overview.sessions,
      estimatedCostUsd: overview.estimatedCostUsd,
      lastUpdatedAt: overview.lastUpdatedAt,
      isScanning: overview.providers.some((provider) => provider.isScanning)
    })
    if (answer.result.accounts) {
      anyAccounts = true
      for (const row of answer.result.accounts.rows) {
        mergeAccountRow(accounts, answer.name, answer.result.hostId, row)
      }
      const since = answer.result.accounts.trackedSince
      if (
        since !== null &&
        (view.accountsTrackedSince === null || since < view.accountsTrackedSince)
      ) {
        view.accountsTrackedSince = since
      }
    }
  }
  view.activeDays = [...view.daily.values()].filter((tokens) => tokens > 0).length
  const allInput = view.newInputTokens + view.cacheTokens
  view.cacheReadShare = allInput > 0 ? view.cacheReadTokens / allInput : null
  view.unpriced.sort((a, b) => b.tokens - a.tokens)
  view.hosts.sort((a, b) => b.totalTokens - a.totalTokens)
  if (anyAccounts) {
    view.accounts = [...accounts.values()].sort((a, b) =>
      a.kind === 'unattributed' ? 1 : b.kind === 'unattributed' ? -1 : b.totalTokens - a.totalTokens
    )
  }
  return view
}

/** "99.6%": one decimal, rounded down, so a share below 100% never reads as 100%. */
export function formatShare(value: number | null): string {
  if (value === null) {
    return 'n/a'
  }
  return `${(Math.floor(value * 1000) / 10).toFixed(1)}%`
}
