import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import {
  updateNoticeFeed,
  type UpdateNoticeFeed,
  type UpdateNoticeFeedState
} from '@/lib/update-notices/update-notice-feed'
import { runtimeHostConnectionStateForEntry } from '@/runtime/hosts/connections/runtime-host-connection-state'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isListedRemoteServer } from '../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { isConnectedRuntimeHostState } from '../../../../../shared/remote-runtime/host-status/runtime-host-connection-state'

export type UpdateNoticeHost = {
  key: string
  name: string
  connected: boolean
  feed: UpdateNoticeFeed
  state: UpdateNoticeFeedState
}

/** This computer and its paired servers, each with the tools it last told us about. */
export function useUpdateNoticeHosts(): UpdateNoticeHost[] {
  const t = useTranslate()
  const environments = useAppStoreKey('runtimeEnvironments')
  const statuses = useRuntimeStatusByEnvironmentId()
  const hosts = useMemo(
    () => [
      {
        key: 'local',
        name: t('overhedge.updateNotices.thisComputer', 'This computer'),
        connected: true,
        feed: updateNoticeFeed('local', { kind: 'local' })
      },
      ...environments.filter(isListedRemoteServer).map(({ id, name }) => ({
        key: `environment:${id}`,
        name: name || id,
        connected: isConnectedRuntimeHostState(
          runtimeHostConnectionStateForEntry(statuses.get(id))
        ),
        feed: updateNoticeFeed(`environment:${id}`, { kind: 'environment', environmentId: id })
      }))
    ],
    [environments, statuses, t]
  )
  useEffect(() => {
    for (const { feed, connected } of hosts) {
      feed.setConnected(connected)
    }
  }, [hosts])

  const last = useRef<readonly UpdateNoticeFeedState[]>([])
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = hosts.map(({ feed }) => feed.subscribe(listener))
      return () => {
        for (const stop of stops) {
          stop()
        }
      }
    },
    [hosts]
  )
  const states = useSyncExternalStore(subscribe, () => {
    const next = hosts.map(({ feed }) => feed.read())
    if (
      next.length !== last.current.length ||
      next.some((state, index) => state !== last.current[index])
    ) {
      last.current = next
    }
    return last.current
  })
  return useMemo(
    () => hosts.map((host, index) => ({ ...host, state: states[index] ?? host.feed.read() })),
    [hosts, states]
  )
}

export function toolCardKey(hostKey: string, toolId: string): string {
  return `${hostKey}/${toolId}`
}
