// Overhedge: the decision-alert settings' defaults, kept apart from decision-notification-settings.ts
// so upstream's notification defaults (read by the profile index worker, whose closure has a size
// budget) do not pull the alert helpers and the mobile push modules they import.
import type { OverhedgeDecisionNotificationSettings } from './decision-notification-settings'

export function overhedgeDecisionNotificationDefaults(): OverhedgeDecisionNotificationSettings {
  return {
    overhedgeDecisionAlerts: true,
    overhedgeOnlyDecisions: false,
    overhedgeDecisionSoundId: 'same',
    overhedgeDecisionSoundPath: null
  }
}
