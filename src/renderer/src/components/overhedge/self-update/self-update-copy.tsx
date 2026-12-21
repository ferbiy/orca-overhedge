// Overhedge: the words for a host that shows the fork update but does not install it itself.
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import { useTranslate } from '@/i18n/use-translate'

type Translate = ReturnType<typeof useTranslate>

export function selfUpdateNoticeOnlyText(status: OverhedgeSelfUpdateStatus, t: Translate): string {
  switch (status.noticeReason) {
    case 'deb':
      return t(
        'overhedge.selfUpdate.notice.deb',
        'This Orca came from a .deb package: install the new .deb from the release page.'
      )
    case 'translocated':
      return t(
        'overhedge.selfUpdate.notice.translocated',
        'Move Orca to the Applications folder and reopen it to update it from here.'
      )
    case 'no-build-for-platform':
      return t(
        'overhedge.selfUpdate.notice.noBuild',
        'This release has no build for this computer.'
      )
    case 'unpackaged':
      return t(
        'overhedge.selfUpdate.notice.unpackaged',
        'A development build does not update itself.'
      )
    case 'server':
    case null:
      return t(
        'overhedge.selfUpdate.notice.server',
        'Servers are updated by hand: install the new build there and restart it.'
      )
  }
}

export function SelfUpdateNoticeOnlyNote({
  status
}: {
  status: OverhedgeSelfUpdateStatus
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {selfUpdateNoticeOnlyText(status, t)}
    </p>
  )
}
