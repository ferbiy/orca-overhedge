// Overhedge: a paired server's own fork update status, in its row under Settings -> Servers. Read
// only: the server checks GitHub itself and is updated by hand (deb, serve); nothing installs here.
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useSelfUpdateStatus } from './use-self-update-status'
import { selfUpdateNoticeOnlyText } from './self-update-copy'

export function OverhedgeServerSelfUpdateNoticeView({
  status
}: {
  status: OverhedgeSelfUpdateStatus
}): React.JSX.Element {
  const t = useTranslate()
  const available = status.available
  return (
    <div className="space-y-1 rounded-md border border-border px-3 py-2">
      <p className="flex items-center gap-2 text-foreground">
        <span
          className={
            available
              ? 'size-2 rounded-full bg-theme-accent'
              : 'size-2 rounded-full bg-status-success'
          }
        />
        {available
          ? t(
              'overhedge.selfUpdate.server.available',
              'Overhedge build {{build}} is available for this server (it runs build {{current}}).',
              { build: available.build, current: status.currentBuild ?? '?' }
            )
          : t(
              'overhedge.selfUpdate.server.current',
              'This server runs Overhedge build {{build}}.',
              {
                build: status.currentBuild ?? '?'
              }
            )}
      </p>
      {available ? (
        <>
          <p className="text-muted-foreground">{selfUpdateNoticeOnlyText(status, t)}</p>
          <button
            type="button"
            className="text-muted-foreground underline hover:text-foreground"
            onClick={(event) => openAppHttpLink(available.url, { event })}
          >
            {t('overhedge.selfUpdate.server.notes', 'Release notes for {{tag}}', {
              tag: available.tag
            })}
          </button>
        </>
      ) : null}
    </div>
  )
}

export function OverhedgeServerSelfUpdateNotice({
  environmentId
}: {
  environmentId: string
}): React.JSX.Element | null {
  const { status } = useSelfUpdateStatus(
    { kind: 'environment', environmentId },
    `environment:${environmentId}`
  )
  return status?.forkBuild ? <OverhedgeServerSelfUpdateNoticeView status={status} /> : null
}
