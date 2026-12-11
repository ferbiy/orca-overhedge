// Overhedge: Settings -> Notifications -> Decisions, as it sits under upstream's toggles: the
// defaults, a chosen own file with "Only decisions" on, and alerts off (sound disabled).
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { SettingsGroup } from '../../settings/section-layout/SettingsGroup'
import { getDefaultNotificationSettings } from '../../../../../shared/notifications/notification-settings-defaults'
import type { NotificationSettings } from '../../../../../shared/notifications/notification-settings-types'
import { OverhedgeDecisionSettings } from './OverhedgeDecisionSettings'

function section(overrides: Partial<NotificationSettings>, width: number) {
  return defineFixture({
    width,
    render: () => (
      <SettingsGroup>
        <OverhedgeDecisionSettings
          notificationSettings={{ ...getDefaultNotificationSettings(), ...overrides }}
          onUpdate={async () => {}}
          pickAudio={async () => null}
        />
      </SettingsGroup>
    )
  })
}

export const defaults420 = section({}, 420)
export const defaults800 = section({}, 800)
export const ownFileOnlyDecisions800 = section(
  {
    overhedgeOnlyDecisions: true,
    overhedgeDecisionSoundId: 'custom',
    overhedgeDecisionSoundPath: '/Users/me/Sounds/decision-chime.mp3'
  },
  800
)
export const alertsOff800 = section({ overhedgeDecisionAlerts: false }, 800)

/** The sound menu open, with the built-in sounds and the own-file entries. */
export const soundMenu800 = defineFixture({
  width: 800,
  render: () => (
    <div className="h-[560px]">
      <SettingsGroup>
        <OverhedgeDecisionSettings
          notificationSettings={{
            ...getDefaultNotificationSettings(),
            overhedgeDecisionSoundId: 'sonar'
          }}
          onUpdate={async () => {}}
          pickAudio={async () => null}
        />
      </SettingsGroup>
    </div>
  ),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('button[aria-label="Decision sound"]')?.click()
  }
})
