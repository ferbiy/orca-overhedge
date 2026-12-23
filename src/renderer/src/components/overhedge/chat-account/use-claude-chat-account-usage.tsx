// Overhedge: the usage gauges of a chat host's Claude accounts, read the way the status bar's
// account switcher reads them (the same owner observation, inactive readings and gauge).
import { useCallback, useEffect, useMemo } from 'react'
import type React from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import {
  accountOwnerFor,
  wslHostDistroForTarget
} from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { emptyClaudeAccountsState } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import { useAccountOwnerUsage } from '@/components/status-bar/usage/use-owner-usage-rate-limits'
import { useProviderAccountList } from '@/components/status-bar/accounts/use-provider-account-list'
import { getOwnerAccountRows } from '@/components/status-bar/accounts/owner-account-rows'
import { getClaudeAccountRosterSyncKey } from '@/components/status-bar/accounts/provider-account-sync-key'
import {
  AccountUsageGauge,
  AccountUsageNotChecked
} from '@/components/status-bar/accounts/AccountUsageGauge'
import { InlineUsageSkeleton } from '@/components/status-bar/usage/InlineProviderUsage'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'

const EMPTY_CLAUDE_ACCOUNTS = emptyClaudeAccountsState()

export type ClaudeChatAccountUsage = {
  /** The user's names for accounts, by id, from the host's account list. */
  displayNames: ReadonlyMap<string, string>
  /** The host's current default (the global selection); undefined until the host lists it. */
  hostDefaultId: string | null | undefined
  /** Accounts that need a sign-in before a chat can use them. */
  needsSignIn: ReadonlySet<string>
  limitsFor: (accountId: string) => ProviderRateLimits | null
  gaugeFor: (accountId: string) => React.ReactNode
  /** Settings → Accounts on the chat's host. */
  openSettingsTarget: RuntimeClientTarget
}

export function useClaudeChatAccountUsage(
  target: RuntimeClientTarget,
  open: boolean
): ClaudeChatAccountUsage {
  const distro = useAppStoreKey('runtimeEnvironments', (environments) =>
    wslHostDistroForTarget(target, environments)
  )
  const owner = useMemo(() => accountOwnerFor(target, distro), [target, distro])
  const ownerUsage = useAccountOwnerUsage(owner, useAppStoreKey('rateLimits'))
  // A WSL host's accounts are this desktop's for its distro, as in the status bar.
  const runtimeTarget = owner.wslHostDistro ? owner.target : target
  const local = runtimeTarget.kind === 'local'
  const syncKey = useAppStoreKey('settings', (settings) =>
    local ? getClaudeAccountRosterSyncKey(settings) : ''
  )
  const { accounts: localRoster, loadAccounts } = useProviderAccountList(
    'claude',
    runtimeTarget,
    syncKey,
    EMPTY_CLAUDE_ACCOUNTS,
    !ownerUsage.remoteOwner || owner.wslHostDistro !== null
  )
  const { roster, rosterKnown, inactiveAccounts } = getOwnerAccountRows(
    'claude',
    ownerUsage,
    localRoster,
    EMPTY_CLAUDE_ACCOUNTS
  )
  useEffect(() => {
    if (!open) {
      return
    }
    if (local) {
      void appStoreActions.fetchInactiveClaudeAccountUsage()
    }
    void loadAccounts().catch((error: unknown) => {
      console.error('Failed to load Claude accounts for the chat account menu:', error)
    })
  }, [open, local, loadAccounts])
  const live = ownerUsage.rateLimits.claude
  const activeId = rosterKnown ? roster.activeAccountId : undefined
  const limitsFor = useCallback(
    (accountId: string): ProviderRateLimits | null =>
      inactiveAccounts.find((entry) => entry.accountId === accountId)?.rateLimits ??
      (accountId === activeId ? live : null),
    [inactiveAccounts, activeId, live]
  )
  const gaugeFor = useCallback(
    (accountId: string): React.ReactNode => {
      const inactive = inactiveAccounts.find((entry) => entry.accountId === accountId)
      if (inactive?.isFetching && !inactive.rateLimits) {
        return <InlineUsageSkeleton />
      }
      const limits = inactive?.rateLimits ?? (accountId === activeId ? live : null)
      if (limits) {
        return (
          <AccountUsageGauge
            limits={limits}
            isFetching={inactive?.isFetching ?? limits.status === 'fetching'}
          />
        )
      }
      // An older or remote host may publish no per-account readings: say nothing rather than guess.
      return local ? <AccountUsageNotChecked /> : null
    },
    [inactiveAccounts, activeId, live, local]
  )
  const displayNames = useMemo(
    () =>
      new Map(
        roster.accounts.flatMap((account) =>
          account.displayName?.trim() ? [[account.id, account.displayName.trim()] as const] : []
        )
      ),
    [roster.accounts]
  )
  const needsSignIn = useMemo(
    () => new Set(roster.accounts.filter((a) => a.needsSignIn).map((a) => a.id)),
    [roster.accounts]
  )
  return {
    displayNames,
    hostDefaultId: activeId,
    needsSignIn,
    limitsFor,
    gaugeFor,
    openSettingsTarget: runtimeTarget
  }
}
