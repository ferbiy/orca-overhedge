// Overhedge: plays the decision sound chosen in Settings -> Notifications -> Decisions. "Same as
// notifications" plays upstream's sound the way every other alert does; a built-in or own file is
// read from this computer's Orca and played here (its banner is silent, see
// decision-notification-settings.ts); "Off" plays nothing.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { playDesktopNotificationSound } from '@/lib/notifications/desktop-notification-sound'
import type { NotificationSettings } from '../../../../../shared/notifications/notification-settings-types'
import {
  OVERHEDGE_DECISION_SOUND_METHOD,
  type OverhedgeDecisionSound
} from '../../../../../shared/rpc-contract/overhedge-open-decisions-params'

type SoundSettings = Pick<
  NotificationSettings,
  'customSoundId' | 'customSoundVolume' | 'overhedgeDecisionSoundId' | 'overhedgeDecisionSoundPath'
>

let cached: { key: string; url: string; audio: HTMLAudioElement } | null = null

function dispose(): void {
  if (cached) {
    cached.audio.pause()
    URL.revokeObjectURL(cached.url)
    cached = null
  }
}

function audioFrom(sound: Extract<OverhedgeDecisionSound, { ok: true }>): HTMLAudioElement {
  const key = `${sound.path}\u0000${sound.base64.length}`
  if (cached?.key === key) {
    return cached.audio
  }
  dispose()
  const binary = atob(sound.base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: sound.mimeType }))
  cached = { key, url, audio: new Audio(url) }
  return cached.audio
}

/** True when a sound played. `force` (the Test button) plays even under macOS Focus. */
export async function playDecisionSound(
  settings: SoundSettings | undefined,
  options: { force?: boolean } = {}
): Promise<boolean> {
  const id = settings?.overhedgeDecisionSoundId ?? 'same'
  const volume = settings?.customSoundVolume ?? 100
  if (id === 'none') {
    return false
  }
  if (id === 'same') {
    if (options.force) {
      const result = await window.api.notifications.playSound({ force: true, volume })
      return result.played
    }
    return playDesktopNotificationSound(settings?.customSoundId ?? 'system', volume)
  }
  try {
    const sound = await callRuntimeRpc<OverhedgeDecisionSound>(
      { kind: 'local' },
      OVERHEDGE_DECISION_SOUND_METHOD,
      options.force ? { force: true } : {},
      { timeoutMs: 10_000 }
    )
    if (!sound.ok) {
      if (sound.reason !== 'focus-active') {
        console.warn('[overhedge-decision-alerts] decision sound unavailable:', sound.reason)
      }
      return false
    }
    const audio = audioFrom(sound)
    audio.currentTime = 0
    audio.volume = Math.min(1, Math.max(0, volume / 100))
    await audio.play()
    return true
  } catch (error) {
    console.warn('[overhedge-decision-alerts] decision sound failed', error)
    return false
  }
}
