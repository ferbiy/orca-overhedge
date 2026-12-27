// Overhedge: the Stats & Usage overview with a period, a scope and "All my computers", read from
// `overhedge.usage.range`. Slot: StatsPane renders it in place of upstream's overview and passes
// upstream's as `fallback`, which shows instead when the shown host's Orca lacks the method.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../../../store'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { useUsageObservation } from '../../../store/slices/usage/use-usage-observation'
import { callRuntimeRpc } from '../../../runtime/rpc/calls/runtime-rpc-call'
import type { OverhedgeUsageProviderId } from '../../../../../shared/overhedge-usage/usage-range-contract'
import { buildUsageRangeView, type UsageRangeHostAnswer } from './usage-range-model'
import { fetchUsageRangeAnswers, type UsageRangeHost } from './usage-range-client'
import { resolveUsagePeriod, todayUsageDay } from './usage-period'
import { useOverhedgeUsageView } from './usage-view-store'
import { OverhedgeUsageOverviewView } from './OverhedgeUsageOverviewView'

const SCAN_POLL_MS = 8_000
const MAX_SCAN_POLLS = 40

function useShownHosts(allComputers: boolean): {
  hosts: UsageRangeHost[]
  hostName: string
  computerCount: number
} {
  const t = useTranslate()
  const statsHost = useAppStoreKey('statsHost')
  const environments = useAppStoreKey('runtimeEnvironments')
  return useMemo(() => {
    const local: UsageRangeHost = {
      key: 'local',
      name: t('overhedge.stats.computers.this', 'This computer'),
      target: { kind: 'local' }
    }
    const remote = environments.map((environment): UsageRangeHost => ({
      key: `environment:${environment.id}`,
      name: environment.name || environment.id,
      target: { kind: 'environment', environmentId: environment.id }
    }))
    const shown =
      statsHost.kind === 'local'
        ? local
        : (remote.find((host) => host.key === `environment:${statsHost.environmentId}`) ?? {
            key: `environment:${statsHost.environmentId}`,
            name: statsHost.environmentId,
            target: statsHost
          })
    return {
      hosts: allComputers ? [local, ...remote] : [shown],
      hostName: shown.name,
      computerCount: 1 + remote.length
    }
  }, [allComputers, environments, statsHost, t])
}

export function OverhedgeUsageOverview({
  fallback
}: {
  fallback: React.ReactNode
}): React.JSX.Element {
  const view = useOverhedgeUsageView()
  const epoch = useAppStoreKey('statsHostEpoch')
  // Upstream's own observation keeps the shown host's scans running, as its overview does.
  useUsageObservation(appStoreActions.observeClaudeUsage)
  useUsageObservation(appStoreActions.observeCodexUsage)
  useUsageObservation(appStoreActions.observeOpenCodeUsage)
  useUsageObservation(appStoreActions.observeMuseUsage)
  const scanMarks = useAppStoreFields(
    ['claudeUsageScanState', 'codexUsageScanState', 'openCodeUsageScanState', 'museUsageScanState'],
    (state) =>
      [
        state.claudeUsageScanState?.lastScanCompletedAt,
        state.codexUsageScanState?.lastScanCompletedAt,
        state.openCodeUsageScanState?.lastScanCompletedAt,
        state.museUsageScanState?.lastScanCompletedAt
      ].join(',')
  )
  const { hosts, hostName, computerCount } = useShownHosts(view.allComputers)
  const today = todayUsageDay()
  const period = resolveUsagePeriod(view.selection, today)
  const [answers, setAnswers] = useState<{ key: string; answers: UsageRangeHostAnswer[] } | null>(
    null
  )
  const [nonce, setNonce] = useState(0)
  const refreshNext = useRef(true)
  const polls = useRef(0)
  const requestKey = `${hosts.map((host) => host.key).join('|')}#${period.from}#${period.to}#${view.scope}#${epoch}`

  useEffect(() => {
    let current = true
    const refresh = refreshNext.current
    refreshNext.current = false
    void fetchUsageRangeAnswers(
      hosts,
      { from: period.from, to: period.to, scope: view.scope, refresh },
      (target, method, params, options) => callRuntimeRpc<unknown>(target, method, params, options)
    ).then((next) => {
      if (current) {
        setAnswers({ key: requestKey, answers: next })
      }
    })
    return () => {
      current = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- requestKey covers hosts, period, scope and the host view; scanMarks and nonce ask again.
  }, [requestKey, scanMarks, nonce])

  const rangeView = useMemo(
    () => (answers ? buildUsageRangeView(answers.answers) : null),
    [answers]
  )
  const scanning = rangeView?.providers.some((provider) => provider.isScanning) ?? false
  useEffect(() => {
    if (!scanning || polls.current >= MAX_SCAN_POLLS) {
      return
    }
    const timer = setTimeout(() => {
      polls.current += 1
      setNonce((value) => value + 1)
    }, SCAN_POLL_MS)
    return () => clearTimeout(timer)
  }, [scanning, answers])

  const first = answers?.answers[0]
  if (!view.allComputers && answers?.key === requestKey && first?.state === 'too-old') {
    return <>{fallback}</>
  }
  const enable = (id: OverhedgeUsageProviderId): void => {
    const state = useAppStore.getState()
    const action =
      id === 'claude'
        ? state.enableClaudeUsage
        : id === 'codex'
          ? state.enableCodexUsage
          : id === 'opencode'
            ? state.enableOpenCodeUsage
            : state.enableMuseUsage
    state.recordFeatureInteraction('usage-tracking')
    void action().then(() => setNonce((value) => value + 1))
  }
  return (
    <OverhedgeUsageOverviewView
      loading={answers?.key !== requestKey || scanning}
      view={rangeView}
      bar={{
        selection: view.selection,
        period,
        scope: view.scope,
        allComputers: view.allComputers,
        hostName,
        computerCount,
        today,
        onSelection: view.setSelection,
        onScope: view.setScope,
        onAllComputers: view.setAllComputers
      }}
      onRefresh={() => {
        const state = useAppStore.getState()
        refreshNext.current = true
        polls.current = 0
        void Promise.allSettled([
          state.refreshClaudeUsage(),
          state.refreshCodexUsage(),
          state.refreshOpenCodeUsage(),
          state.refreshMuseUsage()
        ])
        setNonce((value) => value + 1)
      }}
      {...(view.allComputers ? {} : { onEnable: enable })}
    />
  )
}
