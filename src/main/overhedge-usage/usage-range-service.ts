// Overhedge: the usage-service side of `overhedge.usage.range` (operation `overhedge:range`).
// It answers any [from, to] day range from the stores' persisted aggregates and leaves upstream's
// `getSnapshot` untouched: for each provider it shows the store a copy of its state cut to the range
// and asks for the store's own snapshot with range `all`, so totals, scope rules and prices are
// exactly upstream's. Registered by one slot line in src/main/backend/usage-service.ts.
import type {
  OverhedgeUsageProviderId,
  OverhedgeUsageProviderRange
} from '../../shared/overhedge-usage/usage-range-contract'
import { OVERHEDGE_USAGE_RANGE_OPERATION } from '../../shared/overhedge-usage/usage-range-contract'
import { OverhedgeUsageRangeParams } from '../../shared/rpc-contract/overhedge-usage-range-params'
import { readClaudeAccountLedger } from './claude-account-ledger'
import {
  buildClaudeAccountRows,
  cutUsageStateToDays,
  earliestUsageDay,
  usageStateSupported,
  type ClaudeAccountHomeRow,
  type ClaudeAccountSession,
  type RangeableUsageState
} from './usage-range-query'
import { errorMessage } from '../../shared/errors/error-message'

type RangeStore = {
  whenLoaded(): Promise<void>
  refresh(force?: boolean): unknown
  getSnapshot(scope: never, range: never, limit?: number): unknown
}

type RangeStores = {
  claudeUsage: RangeStore
  codexUsage: RangeStore
  openCodeUsage: RangeStore
  museUsage: RangeStore
}

export type OverhedgeUsageRangeAnswer = {
  providers: OverhedgeUsageProviderRange[]
  claudeAccounts: { rows: ClaudeAccountHomeRow[]; trackedSince: number | null } | null
}

const PROVIDER_STORES: readonly [OverhedgeUsageProviderId, keyof RangeStores][] = [
  ['claude', 'claudeUsage'],
  ['codex', 'codexUsage'],
  ['opencode', 'openCodeUsage'],
  ['muse', 'museUsage']
]

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.map(record).filter((row): row is Record<string, unknown> => row !== null)
    : []
}

/** The persisted state every upstream usage store keeps in its protected `state` field. */
type StoreWithState = { state: unknown }

function storeState(store: RangeStore): StoreWithState {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Every store is a UsageProviderStoreLifecycle, whose persisted state lives in `state`; the range view reads it like the store's own builders do.
  return store as unknown as StoreWithState
}

/** The store's own snapshot over a cut copy of its state. Synchronous on purpose: no other call can
 *  observe the cut state, and the real state is back before anything else runs. */
function snapshotOverCutState(
  store: RangeStore,
  cut: unknown,
  scope: 'orca' | 'all'
): Record<string, unknown> | null {
  const holder = storeState(store)
  const real = holder.state
  holder.state = cut
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Every usage store accepts the shared 'orca' | 'all' scope and the 'all' range.
    const snapshot = store.getSnapshot(scope as never, 'all' as never, 0)
    if (snapshot instanceof Promise) {
      throw new Error('This usage store answers asynchronously; the range view needs an update.')
    }
    return record(snapshot)
  } finally {
    holder.state = real
  }
}

async function providerRange(
  id: OverhedgeUsageProviderId,
  store: RangeStore,
  params: { from: string; to: string; scope: 'orca' | 'all'; refresh?: boolean },
  onClaudeState: (cut: RangeableUsageState) => void
): Promise<OverhedgeUsageProviderRange> {
  const empty = { scanState: null, summary: null, daily: [], modelBreakdown: [], earliestDay: null }
  try {
    await store.whenLoaded()
    if (params.refresh) {
      // Never awaited: a first scan can take minutes; the client reads again later.
      void Promise.resolve(store.refresh(false)).catch(() => {})
    }
    const state = storeState(store).state
    if (!usageStateSupported(id, state)) {
      return { id, status: 'unsupported-schema', ...empty }
    }
    const cut = cutUsageStateToDays(state, params.from, params.to)
    const snapshot = snapshotOverCutState(store, cut, params.scope)
    if (id === 'claude') {
      onClaudeState(cut)
    }
    return {
      id,
      status: 'ok',
      scanState: record(snapshot?.scanState),
      summary: record(snapshot?.summary),
      daily: records(snapshot?.daily),
      modelBreakdown: records(snapshot?.modelBreakdown),
      earliestDay: earliestUsageDay(state)
    }
  } catch (error) {
    return {
      id,
      status: 'error',
      error: errorMessage(error),
      ...empty
    }
  }
}

function claudeSummaryTotals(provider: OverhedgeUsageProviderRange | undefined): {
  tokens: number
  cost: number | null
} {
  const summary = provider?.summary
  const num = (key: string): number => {
    const value = summary?.[key]
    return typeof value === 'number' ? value : 0
  }
  const cost = summary?.estimatedCostUsd
  return {
    tokens:
      num('inputTokens') + num('outputTokens') + num('cacheReadTokens') + num('cacheWriteTokens'),
    cost: typeof cost === 'number' ? cost : null
  }
}

export async function answerOverhedgeUsageRange(
  stores: RangeStores,
  userDataPath: string,
  raw: unknown
): Promise<OverhedgeUsageRangeAnswer> {
  const params = OverhedgeUsageRangeParams.parse(raw)
  const claudeCut: { state: RangeableUsageState | null } = { state: null }
  const providers = await Promise.all(
    PROVIDER_STORES.map(([id, key]) =>
      providerRange(id, stores[key], params, (cut) => {
        claudeCut.state = cut
      })
    )
  )
  const claude = providers.find((provider) => provider.id === 'claude')
  const sessions = claudeCut.state?.sessions
  if (claude?.status !== 'ok' || !sessions) {
    return { providers, claudeAccounts: null }
  }
  const ledger = await readClaudeAccountLedger(userDataPath)
  const totals = claudeSummaryTotals(claude)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: A supported Claude cache (schema 6/7) stores ClaudeUsageSession rows.
  const claudeSessions = sessions as ClaudeAccountSession[]
  return {
    providers,
    claudeAccounts: {
      rows: buildClaudeAccountRows({
        sessions: claudeSessions,
        scope: params.scope,
        ledger: ledger?.entries ?? [],
        totalTokens: totals.tokens,
        totalCostUsd: totals.cost
      }),
      trackedSince: ledger?.startedAt ?? null
    }
  }
}

/** One slot in createUsageService: `registerOverhedgeUsageRange(handlers, stores, host)`. */
export function registerOverhedgeUsageRange(
  handlers: Map<string, (params: unknown) => unknown>,
  stores: RangeStores,
  host: { userDataPath: string }
): void {
  handlers.set(OVERHEDGE_USAGE_RANGE_OPERATION, (raw) =>
    answerOverhedgeUsageRange(stores, host.userDataPath, raw)
  )
}
