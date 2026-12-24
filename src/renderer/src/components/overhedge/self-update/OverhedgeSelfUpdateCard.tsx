// Overhedge: the notice that a newer Overhedge build exists, with its release notes and one
// "Update and restart" button (Mac app, AppImage). Presentational: the host passes status and actions.
import { isWindowsUserAgent } from '@/app-shell/platform/user-agent-platform'
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { Card } from '../../ui/card'
import { NoticeCloseButton } from '../../ui/notice-close-button'
import { Progress } from '../../ui/progress'
import type { CommentMarkdownExtension } from '../../comment-markdown/CommentMarkdown'
import { CommentMarkdownAsync } from '../../comment-markdown/comment-markdown-lazy'
import { SelfUpdateNoticeOnlyNote } from './self-update-copy'

// The notes' header links upstream's release, easily taken for this build's own page.
const NOTES_WITHOUT_LINKS: CommentMarkdownExtension = {
  remarkPlugins: [],
  extraFlowSyntaxMarkers: [],
  sanitizeAttributes: {},
  components: { a: ({ children }) => <>{children}</> }
}

export type SelfUpdateCardProps = {
  status: OverhedgeSelfUpdateStatus
  /** Set after the host refused because agents are working; the card asks to confirm. */
  workingAgents: number | null
  onInstall: () => void
  onRestartAnyway: () => void
  onCancelRestart: () => void
  onDismiss: () => void
  onOpenRelease: (event: React.MouseEvent) => void
}

function InstallProgress({
  status
}: {
  status: OverhedgeSelfUpdateStatus
}): React.JSX.Element | null {
  const t = useTranslate()
  const install = status.install
  if (install.state === 'downloading') {
    return (
      <div className="flex flex-col gap-1.5">
        <Progress value={install.percent} />
        <p className="text-xs text-muted-foreground">
          {t('overhedge.selfUpdate.downloading', 'Downloading... {{percent}}%', {
            percent: install.percent
          })}
        </p>
      </div>
    )
  }
  if (install.state === 'verifying') {
    return (
      <p className="text-xs text-muted-foreground">
        {t(
          'overhedge.selfUpdate.verifying',
          'Checking the download against the release checksum...'
        )}
      </p>
    )
  }
  if (install.state === 'restarting') {
    return (
      <p className="text-xs text-muted-foreground">
        {t('overhedge.selfUpdate.restarting', 'Restarting Orca on the new build...')}
      </p>
    )
  }
  if (install.state === 'error') {
    return <p className="text-xs text-destructive">{install.message}</p>
  }
  return null
}

export function OverhedgeSelfUpdateCard({
  status,
  workingAgents,
  onInstall,
  onRestartAnyway,
  onCancelRestart,
  onDismiss,
  onOpenRelease
}: SelfUpdateCardProps): React.JSX.Element | null {
  const t = useTranslate()
  const release = status.available
  if (!release) {
    return null
  }
  const state = status.install.state
  const busy = state === 'downloading' || state === 'verifying' || state === 'restarting'
  const installable = status.installKind !== 'notice-only' && release.assetName !== null
  return (
    <Card
      size="notice"
      role="complementary"
      aria-label={t('overhedge.selfUpdate.ariaLabel', 'Overhedge update')}
      className="relative"
    >
      <div className="flex flex-col gap-3 p-4">
        {busy ? null : (
          <NoticeCloseButton
            label={t('overhedge.selfUpdate.dismiss', 'Dismiss until the next build')}
            onClick={onDismiss}
          />
        )}
        <div className="flex flex-col gap-1 pe-6">
          <h3 className="text-sm font-semibold">
            {t('overhedge.selfUpdate.title', 'Overhedge build {{build}} is available', {
              build: release.build
            })}
          </h3>
          <p className="text-xs text-muted-foreground">
            {status.currentBuild === null
              ? t('overhedge.selfUpdate.versionLine', 'Orca {{base}}', { base: release.base })
              : t(
                  'overhedge.selfUpdate.versionLineFrom',
                  'Orca {{base}}, you run build {{current}}',
                  {
                    base: release.base,
                    current: status.currentBuild
                  }
                )}
            {release.releasesBehind > 1
              ? ` ${t('overhedge.selfUpdate.behind', '({{count}} builds behind)', {
                  count: release.releasesBehind
                })}`
              : ''}
          </p>
        </div>
        {release.notes ? (
          <div className="max-h-48 overflow-y-auto overscroll-contain rounded-md border border-border bg-muted/30 px-3 py-2 scrollbar-sleek">
            <CommentMarkdownAsync
              content={release.notes}
              variant="compact"
              extension={NOTES_WITHOUT_LINKS}
              className="text-xs leading-relaxed text-foreground [&_h2]:text-xs [&_h2]:font-semibold"
              fallbackClassName="whitespace-pre-wrap text-xs"
            />
          </div>
        ) : null}
        <button
          type="button"
          className="self-start text-xs text-muted-foreground underline hover:text-foreground"
          onClick={onOpenRelease}
        >
          {t('overhedge.selfUpdate.releasePage', 'Release page')}
        </button>
        <InstallProgress status={status} />
        {workingAgents !== null && workingAgents > 0 && !busy ? (
          <div className="flex flex-col gap-2 rounded-md border border-border px-3 py-2">
            <p className="text-xs text-foreground">
              {t(
                'overhedge.selfUpdate.workingAgents',
                '{{count}} agents are still working. Restart now anyway?',
                { count: workingAgents }
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {isWindowsUserAgent()
                ? t(
                    'auto.components.UpdateCard.b1d867f4fb',
                    "Your terminal sessions won't be interrupted during the update."
                  )
                : t(
                    'auto.components.UpdateCard.2d6c3703a9',
                    "Your terminal sessions and most chats won't be interrupted during the update."
                  )}
            </p>
            <div className="flex gap-2">
              <Button variant="default" size="sm" onClick={onRestartAnyway}>
                {t('overhedge.selfUpdate.restartAnyway', 'Restart anyway')}
              </Button>
              <Button variant="ghost" size="sm" onClick={onCancelRestart}>
                {t('overhedge.selfUpdate.notNow', 'Not now')}
              </Button>
            </div>
          </div>
        ) : installable ? (
          <Button
            variant="default"
            size="sm"
            className="w-full"
            disabled={busy}
            onClick={onInstall}
          >
            {state === 'error'
              ? t('overhedge.selfUpdate.retry', 'Try again')
              : t('overhedge.selfUpdate.install', 'Update and restart')}
          </Button>
        ) : (
          <SelfUpdateNoticeOnlyNote status={status} />
        )}
      </div>
    </Card>
  )
}
