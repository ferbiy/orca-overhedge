// Overhedge: gives the decision alerts' sound RPC (runtime side, no Electron) upstream's sound
// picker and Focus check, loaded on first use. Main's IPC setup calls it once.
import { provideDecisionSoundSelection } from '../../chat-routing/decision-sound-selection'

export function provideOverhedgeDecisionSound(): void {
  provideDecisionSoundSelection(async () => {
    const [selection, focus] = await Promise.all([
      import('./notification-sound-selection'),
      import('../../notifications/notification-focus-state')
    ])
    return {
      getSelectedNotificationSoundPath: selection.getSelectedNotificationSoundPath,
      NOTIFICATION_SOUND_MIME_BY_EXTENSION: selection.NOTIFICATION_SOUND_MIME_BY_EXTENSION,
      isOrcaSilencedByFocus: focus.isOrcaSilencedByFocus
    }
  })
}
