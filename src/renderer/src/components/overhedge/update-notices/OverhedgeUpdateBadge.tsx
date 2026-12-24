import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { openUpdateCard, SELF_UPDATE_CARD } from '@/lib/update-notices/update-notice-cards'
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import { LOCAL_TARGET } from '../self-update/self-update-client'
import { useSelfUpdateStatus } from '../self-update/use-self-update-status'
import { updateBadgeSummary } from './update-badge-summary'
import { UpdateBadge } from './UpdateBadge'
import { UpdateHostSection, type HostOverhedgeBuild } from './UpdateHostSection'
import { toolCardKey, useUpdateNoticeHosts, type UpdateNoticeHost } from './use-update-notice-hosts'

function overhedgeBuild(status: OverhedgeSelfUpdateStatus | null): HostOverhedgeBuild | null {
  return status?.forkBuild && status.currentBuild !== null
    ? {
        build: status.currentBuild,
        available: status.checkEnabled ? (status.available?.build ?? null) : null
      }
    : null
}

function HostSection({
  host,
  close
}: {
  host: UpdateNoticeHost
  close: () => void
}): React.JSX.Element | null {
  const { status } = useSelfUpdateStatus(host.feed.target, host.key)
  const show = (key: string): void => {
    close()
    openUpdateCard(key)
  }
  return (
    <UpdateHostSection
      name={host.name}
      offline={false}
      overhedge={overhedgeBuild(status)}
      tools={host.state.tools}
      onShowOverhedge={
        // Its card is only in the main window.
        host.key === 'local' && isMainWindow() ? () => show(SELF_UPDATE_CARD) : null
      }
      onShowTool={(id) => show(toolCardKey(host.key, id))}
    />
  )
}

function OfflineHostSection({
  host,
  close
}: {
  host: UpdateNoticeHost
  close: () => void
}): React.JSX.Element | null {
  return (
    <UpdateHostSection
      name={host.name}
      offline
      overhedge={null}
      tools={host.state.tools}
      onShowOverhedge={null}
      onShowTool={(id) => {
        close()
        openUpdateCard(toolCardKey(host.key, id))
      }}
    />
  )
}

/** This window's own build and every connected host's tools, always in view. */
export function OverhedgeUpdateBadge(): React.JSX.Element | null {
  const hosts = useUpdateNoticeHosts()
  const local = overhedgeBuild(useSelfUpdateStatus(LOCAL_TARGET, 'local').status)
  return (
    <UpdateBadge
      build={local?.build ?? null}
      selfUpdate={local !== null && local.available !== null}
      summary={updateBadgeSummary(hosts.map((host) => host.state.tools))}
    >
      {(close) =>
        hosts.map((host) =>
          // Asking a host for its build would dial one that isn't connected.
          host.connected ? (
            <HostSection key={host.key} host={host} close={close} />
          ) : (
            <OfflineHostSection key={host.key} host={host} close={close} />
          )
        )
      }
    </UpdateBadge>
  )
}
