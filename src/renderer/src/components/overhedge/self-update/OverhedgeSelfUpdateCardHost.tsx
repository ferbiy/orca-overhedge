// Overhedge: this computer's fork update notice in the notification stack. It opens by itself in the
// main window until dismissed for that build, and from the badge in any; only the button installs.
import { useState } from 'react'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import {
  closeUpdateCard,
  SELF_UPDATE_CARD,
  useUpdateCards
} from '@/lib/update-notices/update-notice-cards'
import { installSelfUpdate, LOCAL_TARGET } from './self-update-client'
import { selfUpdateBusy, useSelfUpdateStatus } from './use-self-update-status'
import { OverhedgeSelfUpdateCard } from './OverhedgeSelfUpdateCard'

const DISMISSED_KEY = 'overhedge.selfUpdate.dismissedTag'

function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

export function OverhedgeSelfUpdateCardHost({
  autoOpen
}: {
  autoOpen: boolean
}): React.JSX.Element | null {
  const opened = useUpdateCards().opened.has(SELF_UPDATE_CARD)
  const { status, setStatus } = useSelfUpdateStatus(LOCAL_TARGET, 'local')
  const [dismissed, setDismissed] = useState(readDismissed)
  const [workingAgents, setWorkingAgents] = useState<number | null>(null)
  const release = status?.available
  if (!status?.forkBuild || !status.checkEnabled || !release) {
    return null
  }
  const autoOpened = autoOpen && (dismissed !== release.tag || selfUpdateBusy(status))
  if (!opened && !autoOpened) {
    return null
  }

  const install = (restartWithWorkingAgents: boolean): void => {
    setWorkingAgents(null)
    void installSelfUpdate(release.tag, restartWithWorkingAgents)
      .then((result) => {
        if (!result.ok && result.reason === 'working-agents') {
          setWorkingAgents(result.workingAgents)
          return
        }
        setStatus({
          ...status,
          install: result.ok
            ? { state: 'downloading', tag: release.tag, percent: 0 }
            : { state: 'error', tag: release.tag, message: result.message }
        })
      })
      .catch((error: unknown) => {
        setStatus({
          ...status,
          install: {
            state: 'error',
            tag: release.tag,
            message: error instanceof Error ? error.message : String(error)
          }
        })
      })
  }

  return (
    <OverhedgeSelfUpdateCard
      status={status}
      workingAgents={workingAgents}
      onInstall={() => install(false)}
      onRestartAnyway={() => install(true)}
      onCancelRestart={() => setWorkingAgents(null)}
      onDismiss={() => {
        try {
          window.localStorage.setItem(DISMISSED_KEY, release.tag)
        } catch {
          // Without storage the notice just comes back next launch.
        }
        setDismissed(release.tag)
        closeUpdateCard(SELF_UPDATE_CARD)
      }}
      onOpenRelease={(event) => openAppHttpLink(release.url, { event })}
    />
  )
}
