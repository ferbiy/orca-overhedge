// Overhedge: hands the decision-sound read upstream's sound picker and Focus check without
// importing them here. The picker imports Orca's built-in sounds as assets, which the RPC catalog
// generator cannot bundle, and the Focus check reaches Electron, which the runtime must not load;
// main's IPC setup provides both lazily (overhedge-decision-sound-provider.ts).
import type * as SoundSelection from '../ipc/notifications/notification-sound-selection'

export type DecisionSoundSelection = Pick<
  typeof SoundSelection,
  'getSelectedNotificationSoundPath' | 'NOTIFICATION_SOUND_MIME_BY_EXTENSION'
> & {
  /** True when a system Focus may silence Orca's notifications. */
  isOrcaSilencedByFocus?: () => Promise<boolean>
}

let loader: (() => Promise<DecisionSoundSelection>) | null = null

export function provideDecisionSoundSelection(load: () => Promise<DecisionSoundSelection>): void {
  loader = load
}

/** Null before main's notification setup ran (no sound then). */
export function loadDecisionSoundSelection(): Promise<DecisionSoundSelection> | null {
  return loader ? loader() : null
}
