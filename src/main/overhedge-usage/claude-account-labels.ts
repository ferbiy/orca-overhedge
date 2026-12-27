// Overhedge: turns the usage service's per-folder Claude rows into what Stats & Usage shows: the
// managed account's email, "System default", another folder, or Unattributed.
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import type { OverhedgeUsageAccountRow } from '../../shared/overhedge-usage/usage-range-contract'
import type { ClaudeAccountHomeRow } from './usage-range-query'

export type ClaudeAccountDirectory = {
  accounts: readonly { id: string; email: string }[]
  accountHome(accountId: string): string | null
  systemDefaultHome: string
}

function sameFolder(left: string, right: string): boolean {
  const trim = (path: string): string => (path.endsWith(sep) ? path.slice(0, -1) : path)
  return trim(left) === trim(right)
}

/** `<userData>/claude-profiles/<id>/home` -> `<id>`: an account removed since keeps its id. */
function profileIdFromHome(home: string): string | null {
  const parts = home.split(sep).filter(Boolean)
  const at = parts.lastIndexOf('claude-profiles')
  return at !== -1 && parts[at + 2] === 'home' && at + 3 === parts.length ? parts[at + 1] : null
}

function shortHome(home: string): string {
  const user = homedir()
  return home === user || home.startsWith(user + sep) ? `~${home.slice(user.length)}` : home
}

function describeHome(
  home: string,
  directory: ClaudeAccountDirectory
): Pick<OverhedgeUsageAccountRow, 'kind' | 'accountId' | 'label'> {
  for (const account of directory.accounts) {
    const accountHome = directory.accountHome(account.id)
    if (accountHome && sameFolder(accountHome, home)) {
      return { kind: 'managed', accountId: account.id, label: account.email }
    }
  }
  const profileId = profileIdFromHome(home)
  if (profileId) {
    const known = directory.accounts.find((account) => account.id === profileId)
    return { kind: 'managed', accountId: profileId, label: known?.email ?? null }
  }
  if (
    sameFolder(home, directory.systemDefaultHome) ||
    sameFolder(home, join(homedir(), '.claude'))
  ) {
    return { kind: 'system', accountId: null, label: 'System default' }
  }
  return { kind: 'other', accountId: null, label: shortHome(home) }
}

export function labelClaudeAccountRows(
  rows: readonly ClaudeAccountHomeRow[],
  directory: ClaudeAccountDirectory
): OverhedgeUsageAccountRow[] {
  const merged = new Map<string, OverhedgeUsageAccountRow>()
  for (const row of rows) {
    const described: Pick<OverhedgeUsageAccountRow, 'kind' | 'accountId' | 'label'> =
      row.home === null
        ? { kind: 'unattributed', accountId: null, label: null }
        : describeHome(row.home, directory)
    const key = `${described.kind}:${described.accountId ?? described.label ?? ''}`
    const existing = merged.get(key)
    if (existing) {
      existing.sessions += row.sessions
      existing.totalTokens += row.totalTokens
      existing.estimatedCostUsd =
        existing.estimatedCostUsd === null && row.estimatedCostUsd === null
          ? null
          : (existing.estimatedCostUsd ?? 0) + (row.estimatedCostUsd ?? 0)
    } else {
      merged.set(key, {
        ...described,
        sessions: row.sessions,
        totalTokens: row.totalTokens,
        estimatedCostUsd: row.estimatedCostUsd
      })
    }
  }
  return [...merged.values()]
}
