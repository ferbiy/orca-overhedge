// Overhedge: Settings -> Updates rows for the fork's own update check. Hidden on official Orca and on
// hosts without the methods. Checks are on by default; installing stays on click unless auto-install.
import { toast } from 'sonner'
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { SettingsRow, SettingsSwitchRow } from '../../settings/form-controls/SettingsFormControls'
import { SearchableSetting } from '../../settings/section-layout/SearchableSetting'
import { LOCAL_TARGET, writeSelfUpdatePrefs } from './self-update-client'
import { useSelfUpdateStatus } from './use-self-update-status'

export function OverhedgeSelfUpdateSettingsView({
  status,
  checkingNow,
  onCheckNow,
  onChange
}: {
  status: OverhedgeSelfUpdateStatus
  checkingNow: boolean
  onCheckNow: () => void
  onChange: (patch: { checkEnabled?: boolean; autoInstall?: boolean }) => void
}): React.JSX.Element {
  const t = useTranslate()
  const available = status.available
  const summary = status.checkError
    ? t('overhedge.selfUpdate.settings.checkFailed', 'Last check failed: {{error}}', {
        error: status.checkError
      })
    : available
      ? t('overhedge.selfUpdate.settings.available', 'Build {{build}} is available ({{tag}}).', {
          build: available.build,
          tag: available.tag
        })
      : status.lastCheckedAt
        ? t('overhedge.selfUpdate.settings.upToDate', 'Build {{build}} is the newest.', {
            build: status.currentBuild ?? '?'
          })
        : t('overhedge.selfUpdate.settings.notChecked', 'Not checked yet.')
  return (
    <>
      <SettingsSwitchRow
        label={t('overhedge.selfUpdate.settings.check', 'Check for Overhedge updates')}
        description={t(
          'overhedge.selfUpdate.settings.checkDescription',
          'Looks for new Overhedge builds on GitHub every few hours. Official Orca updates stay off in this build.'
        )}
        checked={status.checkEnabled}
        onChange={(checkEnabled) => onChange({ checkEnabled })}
      />
      {status.installKind === 'notice-only' ? null : (
        <SettingsSwitchRow
          label={t(
            'overhedge.selfUpdate.settings.autoInstall',
            'Install Overhedge updates on quit'
          )}
          description={t(
            'overhedge.selfUpdate.settings.autoInstallDescription',
            'Downloads a new build in the background and installs it the next time you quit Orca. When off, a build installs only when you click Update and restart.'
          )}
          checked={status.autoInstall}
          onChange={(autoInstall) => onChange({ autoInstall })}
        />
      )}
      <SettingsRow
        label={t('overhedge.selfUpdate.settings.status', 'Overhedge build {{build}}', {
          build: status.currentBuild ?? '?'
        })}
        description={summary}
        control={
          <Button variant="outline" size="sm" disabled={checkingNow} onClick={onCheckNow}>
            {checkingNow
              ? t('overhedge.selfUpdate.settings.checking', 'Checking...')
              : t('overhedge.selfUpdate.settings.checkNow', 'Check now')}
          </Button>
        }
      />
    </>
  )
}

export function OverhedgeSelfUpdateSettings({
  forceVisible = false
}: {
  forceVisible?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const { status, setStatus, checkNow, checkingNow } = useSelfUpdateStatus(LOCAL_TARGET, 'local')
  if (!status?.forkBuild) {
    return null
  }
  return (
    <SearchableSetting
      title={t('overhedge.selfUpdate.settings.check', 'Check for Overhedge updates')}
      description={t('overhedge.selfUpdate.settings.searchDescription', 'Overhedge fork builds')}
      keywords={[
        t('overhedge.selfUpdate.settings.keywordFork', 'Overhedge fork'),
        t('overhedge.selfUpdate.settings.keywordRelease', 'release build')
      ]}
      forceVisible={forceVisible}
    >
      <OverhedgeSelfUpdateSettingsView
        status={status}
        checkingNow={checkingNow}
        onCheckNow={() => {
          void checkNow().catch(() =>
            toast.error(
              t('overhedge.selfUpdate.settings.checkError', 'Could not check for updates.')
            )
          )
        }}
        onChange={(patch) => {
          setStatus({ ...status, ...patch })
          void writeSelfUpdatePrefs(patch)
            .then((next) => setStatus(next))
            .catch(() => {
              setStatus(status)
              toast.error(
                t('overhedge.selfUpdate.settings.saveError', 'Could not save the setting.')
              )
            })
        }}
      />
    </SearchableSetting>
  )
}
