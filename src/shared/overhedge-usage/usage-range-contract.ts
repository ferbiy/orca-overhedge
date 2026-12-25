// Overhedge: `overhedge.usage.range`, one host's token usage for any [from, to] day range, with
// Claude usage split by the account each session ran under. See OVERHEDGE.md, "Stats & Usage:
// period, all computers, accounts". Plain types only: shared by main, renderer and tests.

export const OVERHEDGE_USAGE_RANGE_METHOD = 'overhedge.usage.range'
/** The usage-service operation the RPC forwards to (same service on the desktop and orcad). */
export const OVERHEDGE_USAGE_RANGE_OPERATION = 'overhedge:range'
export const OVERHEDGE_USAGE_RANGE_VERSION = 1

export type OverhedgeUsageScope = 'orca' | 'all'
export type OverhedgeUsageProviderId = 'claude' | 'codex' | 'opencode' | 'muse'
export const OVERHEDGE_USAGE_PROVIDER_IDS: readonly OverhedgeUsageProviderId[] = [
  'claude',
  'codex',
  'opencode',
  'muse'
]

export type OverhedgeUsageRangeParams = {
  /** Inclusive local calendar days of the answering host, `YYYY-MM-DD`. */
  from: string
  to: string
  scope: OverhedgeUsageScope
  /** Start a scan in the background when a provider's data is stale; the answer never waits. */
  refresh?: boolean
}

/**
 * One provider's upstream snapshot for the range, minus recent sessions. The shapes are the
 * provider's own `getSnapshot` result, so the renderer normalizes them with upstream's code.
 * `status: 'unsupported-schema'` means this fork build does not know the host's cache layout.
 */
export type OverhedgeUsageProviderRange = {
  id: OverhedgeUsageProviderId
  status: 'ok' | 'unsupported-schema' | 'error'
  error?: string
  scanState: Record<string, unknown> | null
  summary: Record<string, unknown> | null
  daily: Record<string, unknown>[]
  modelBreakdown: Record<string, unknown>[]
  /** Earliest day with data at all (ignores the range), to show how far back history goes. */
  earliestDay: string | null
}

export type OverhedgeUsageAccountKind = 'managed' | 'system' | 'other' | 'unattributed'

export type OverhedgeUsageAccountRow = {
  kind: OverhedgeUsageAccountKind
  /** Managed account id; null for the System default, another folder, or Unattributed. */
  accountId: string | null
  /** What the user sees: the account email, "System default", or a folder. Null for Unattributed. */
  label: string | null
  sessions: number
  totalTokens: number
  /** API list-price equivalent of these tokens; null when no model of theirs has a price. */
  estimatedCostUsd: number | null
}

export type OverhedgeUsageAccounts = {
  /** Claude only: the transcripts carry no account, so Orca records it from Claude's hooks. */
  provider: 'claude'
  rows: OverhedgeUsageAccountRow[]
  /** When this host started recording accounts; older usage is Unattributed. */
  trackedSince: number | null
}

export type OverhedgeUsageRangeResult = {
  version: number
  /** The answering runtime's id: the same host reached twice answers with the same id. */
  hostId: string
  from: string
  to: string
  scope: OverhedgeUsageScope
  generatedAt: number
  providers: OverhedgeUsageProviderRange[]
  accounts: OverhedgeUsageAccounts | null
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function isUsageDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) {
    return false
  }
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function formatUsageDay(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Moves a `YYYY-MM-DD` day by whole calendar days. */
export function shiftUsageDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`, both included; 0 when `to` is before `from`. */
export function countUsageDays(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  return end < start ? 0 : Math.round((end - start) / 86_400_000) + 1
}
