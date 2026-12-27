import { Suspense, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { dismissUpdateCard } from '@/lib/update-notices/update-notice-cards'
import { toRemoteRuntimePtyId } from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import type {
  UpdateNoticeRun,
  UpdateNoticeStartResult,
  UpdateNoticeTool
} from '../../../../../shared/update-notices/update-notice-contract'
import { ToolUpdateCard } from './ToolUpdateCard'
import type { UpdateNoticeHost } from './use-update-notice-hosts'
import { useSeenUpdate } from './use-seen-update'
import { errorMessage } from '../../../../../shared/errors/error-message'

const AgentTerminalPreview = lazy(() =>
  import('../../dashboard/terminal-preview/AgentTerminalPreview').then((module) => ({
    default: module.AgentTerminalPreview
  }))
)

function runPtyId(host: UpdateNoticeHost, run: UpdateNoticeRun | null): string | null {
  if (!run?.terminal) {
    return null
  }
  const { target } = host.feed
  return target.kind === 'local'
    ? run.terminal.ptyId
    : toRemoteRuntimePtyId(run.terminal.handle, target.environmentId)
}

function refusal(result: Extract<UpdateNoticeStartResult, { ok: false }>, t: Translate): string {
  switch (result.reason) {
    case 'changed':
      return t(
        'overhedge.updateNotices.changed',
        'This update changed since it was shown. Look at it again before you start it.'
      )
    case 'running':
      return t('overhedge.updateNotices.running', 'This update is already running.')
    case 'person-only':
      return t(
        'overhedge.updateNotices.personOnly',
        'This host only takes updates from a person in an Orca window that may manage it.'
      )
    case 'failed':
      return result.message
  }
}

export function ToolUpdateCardHost({
  cardKey,
  host,
  tool
}: {
  cardKey: string
  host: UpdateNoticeHost
  tool: UpdateNoticeTool
}): React.JSX.Element {
  const t = useTranslate()
  const [starting, setStarting] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { run, releaseUrl } = tool
  const { seen, ready, changed } = useSeenUpdate(tool)
  const ptyId = runPtyId(host, run)
  const start = (): void => {
    setStarting(true)
    setError(null)
    void host.feed
      .start(seen)
      .then((result) => setError(result.ok ? null : refusal(result, t)))
      .catch((failure: unknown) => setError(errorMessage(failure)))
      .finally(() => setStarting(false))
  }
  const choose = (input: string): void => {
    if (!run) {
      return
    }
    setChoosing(true)
    setError(null)
    void host.feed
      .choose(tool.id, run.runId, input)
      .then((sent) =>
        setError(
          sent
            ? null
            : t(
                'overhedge.updateNotices.choiceGone',
                'The update has already moved on from this step.'
              )
        )
      )
      .catch((failure: unknown) => setError(errorMessage(failure)))
      .finally(() => setChoosing(false))
  }
  return (
    <ToolUpdateCard
      tool={tool}
      host={host.name}
      offline={host.state.status === 'offline'}
      starting={starting}
      choosing={choosing}
      changed={changed}
      ready={ready}
      error={error}
      terminal={
        ptyId && host.state.status !== 'offline'
          ? () => (
              <Suspense fallback={null}>
                <AgentTerminalPreview key={ptyId} ptyId={ptyId} className="h-full" />
              </Suspense>
            )
          : null
      }
      onStart={start}
      onChoose={choose}
      onDismiss={() => {
        dismissUpdateCard(cardKey, tool)
        if (run && run.outcome !== 'running') {
          // Left on the host, it shows again after this window restarts.
          void host.feed.dismissRun(tool.id, run.runId).catch(() => {})
        }
      }}
      onOpenRelease={releaseUrl ? (event) => openAppHttpLink(releaseUrl, { event }) : null}
    />
  )
}
