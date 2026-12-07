// Overhedge: hands the decision-sound read upstream's sound picker without importing it here. The
// picker imports Orca's built-in sounds as assets, which the RPC catalog generator cannot bundle,
// so main's notification setup provides it lazily (notifications.ts, one line).
import type * as SoundSelection from '../ipc/notifications/notification-sound-selection'

export type DecisionSoundSelection = Pick<
  typeof SoundSelection,
  'getSelectedNotificationSoundPath' | 'NOTIFICATION_SOUND_MIME_BY_EXTENSION'
>

let loader: (() => Promise<DecisionSoundSelection>) | null = null

export function provideDecisionSoundSelection(load: () => Promise<DecisionSoundSelection>): void {
  loader = load
}

/** Null before main's notification setup ran (no sound then). */
export function loadDecisionSoundSelection(): Promise<DecisionSoundSelection> | null {
  return loader ? loader() : null
}
