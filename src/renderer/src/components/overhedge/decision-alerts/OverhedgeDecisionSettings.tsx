// Overhedge: Settings -> Notifications -> Decisions. A switch for decision alerts, "Only decisions
// from chats" (finished turns in chats stay quiet; decisions and permission/question prompts still
// notify), and the decision sound with a Test button. See OVERHEDGE.md, "Decision alerts".
import { useState } from 'react'
import { toast } from 'sonner'
import { BellRing, FileAudio, ListChecks, Play, Upload, VolumeX } from 'lucide-react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  OVERHEDGE_DECISION_BUILT_IN_SOUNDS,
  type OverhedgeDecisionSoundId
} from '../../../../../shared/overhedge-decisions/decision-notification-settings'
import { usesCustomNotificationSound } from '../../../../../shared/notifications/notification-settings-types'
import { getNotificationSoundOptions } from '@/components/notifications/notification-sound-options'
import { NotificationSettingToggle } from '@/components/settings/notifications/NotificationSettingToggle'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { playDecisionSound } from './decision-sound'

type NotificationSettings = GlobalSettings['notifications']

const CHOOSE_FILE = 'choose-custom-file'

const pickAudioFile = (): Promise<string | null> => window.api.shell.pickAudio()

export type OverhedgeDecisionSettingsProps = {
  notificationSettings: NotificationSettings
  onUpdate: (updates: Partial<NotificationSettings>) => Promise<void>
  /** Picks an audio file; the desktop's own picker unless a fixture passes one. */
  pickAudio?: () => Promise<string | null>
}

function isDecisionSoundId(value: string): value is OverhedgeDecisionSoundId {
  return (
    value === 'same' ||
    value === 'none' ||
    value === 'custom' ||
    (OVERHEDGE_DECISION_BUILT_IN_SOUNDS as readonly string[]).includes(value)
  )
}

export function OverhedgeDecisionSettings({
  notificationSettings,
  onUpdate,
  pickAudio = pickAudioFile
}: OverhedgeDecisionSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const mounted = useMountedRef()
  const [picking, setPicking] = useState(false)
  const enabled = notificationSettings.enabled
  const alertsOn = enabled && notificationSettings.overhedgeDecisionAlerts
  const soundId = notificationSettings.overhedgeDecisionSoundId
  const soundPath = notificationSettings.overhedgeDecisionSoundPath
  const builtIns = getNotificationSoundOptions(null).filter((option) =>
    (OVERHEDGE_DECISION_BUILT_IN_SOUNDS as readonly string[]).includes(option.id)
  )

  const test = async (next: NotificationSettings = notificationSettings): Promise<void> => {
    if (next.overhedgeDecisionSoundId === 'none') {
      return
    }
    const sameAsSystem =
      next.overhedgeDecisionSoundId === 'same' && !usesCustomNotificationSound(next.customSoundId)
    if (sameAsSystem) {
      // The system sound comes with a banner, so the test is a test notification.
      await window.api.notifications.dispatch({ source: 'test' })
      return
    }
    if (!(await playDecisionSound(next, { force: true }))) {
      toast.error(
        t('overhedge.decisionAlerts.soundFailed', 'The decision sound could not be played')
      )
    }
  }

  const chooseFile = async (): Promise<void> => {
    setPicking(true)
    try {
      const path = await pickAudio()
      if (path) {
        const updates = {
          overhedgeDecisionSoundId: 'custom' as const,
          overhedgeDecisionSoundPath: path
        }
        await onUpdate(updates)
        await test({ ...notificationSettings, ...updates })
      }
    } finally {
      if (mounted.current) {
        setPicking(false)
      }
    }
  }

  const select = async (value: string): Promise<void> => {
    if (value === CHOOSE_FILE || (value === 'custom' && !soundPath)) {
      await chooseFile()
      return
    }
    if (!isDecisionSoundId(value)) {
      return
    }
    await onUpdate({ overhedgeDecisionSoundId: value })
    if (value !== 'same' && value !== 'none') {
      await test({ ...notificationSettings, overhedgeDecisionSoundId: value })
    }
  }

  return (
    <div data-overhedge-decision-settings="">
      <NotificationSettingToggle
        icon={<ListChecks className="size-4" />}
        label={t('overhedge.decisionAlerts.toggleLabel', 'Decisions')}
        description={t(
          'overhedge.decisionAlerts.toggleDescription',
          'A chat asks you to decide something (a decision card). Once per new decision; clicking it opens the chat at the first open decision.'
        )}
        checked={notificationSettings.overhedgeDecisionAlerts}
        disabled={!enabled}
        onToggle={() =>
          void onUpdate({ overhedgeDecisionAlerts: !notificationSettings.overhedgeDecisionAlerts })
        }
      />
      <NotificationSettingToggle
        icon={<BellRing className="size-4" />}
        label={t('overhedge.decisionAlerts.onlyLabel', 'Only decisions from chats')}
        description={t(
          'overhedge.decisionAlerts.onlyDescription',
          'Chats stay quiet when they just finish a turn. Decisions, permission requests and questions still notify.'
        )}
        checked={notificationSettings.overhedgeOnlyDecisions}
        disabled={!enabled}
        onToggle={() =>
          void onUpdate({ overhedgeOnlyDecisions: !notificationSettings.overhedgeOnlyDecisions })
        }
      />
      <div data-settings-row="" className="space-y-2 py-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <FileAudio className="size-4" />
            <Label>{t('overhedge.decisionAlerts.soundLabel', 'Decision sound')}</Label>
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              'overhedge.decisionAlerts.soundDescription',
              'Its own sound, so a decision is easy to tell from other alerts.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={soundId}
            disabled={!alertsOn || picking}
            onValueChange={(value) => void select(value)}
          >
            <SelectTrigger
              className="w-full max-w-[360px]"
              size="sm"
              aria-label={t('overhedge.decisionAlerts.soundLabel', 'Decision sound')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" className="w-[--radix-select-trigger-width]">
              <SelectItem value="same">
                <BellRing className="size-4" />
                <span className="truncate">
                  {t('overhedge.decisionAlerts.soundSame', 'Same as notifications')}
                </span>
              </SelectItem>
              <SelectItem value="none">
                <VolumeX className="size-4" />
                <span className="truncate">{t('overhedge.decisionAlerts.soundOff', 'Off')}</span>
              </SelectItem>
              <SelectSeparator />
              {builtIns.map((option) => {
                const Icon = option.icon
                return (
                  <SelectItem key={option.id} value={option.id}>
                    <Icon className="size-4" />
                    <span className="truncate">{option.title}</span>
                  </SelectItem>
                )
              })}
              {soundPath ? (
                <SelectItem value="custom">
                  <FileAudio className="size-4" />
                  <span className="truncate">
                    {t('overhedge.decisionAlerts.soundCustom', 'Own file')}
                  </span>
                </SelectItem>
              ) : null}
              <SelectSeparator />
              <SelectItem value={CHOOSE_FILE}>
                <Upload className="size-4" />
                <span>
                  {soundPath
                    ? t('overhedge.decisionAlerts.soundChange', 'Change own file')
                    : t('overhedge.decisionAlerts.soundChoose', 'Choose own file')}
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={!alertsOn || soundId === 'none'}
            onClick={() => void test()}
          >
            <Play className="size-3.5" />
            {t('overhedge.decisionAlerts.test', 'Test')}
          </Button>
        </div>
        {soundId === 'custom' && soundPath ? (
          <p className="truncate font-mono text-[11px] text-muted-foreground" title={soundPath}>
            {t('overhedge.decisionAlerts.soundCustomPath', 'Own file:')} {soundPath}
          </p>
        ) : null}
      </div>
    </div>
  )
}
