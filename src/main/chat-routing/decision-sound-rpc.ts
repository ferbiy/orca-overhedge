// Overhedge: `overhedge.decisionSound`, the sound chosen for decision alerts (Settings ->
// Notifications -> Decisions): a built-in Orca sound or the person's own file, as bytes the window
// plays. The file comes from this computer's settings, never from the caller. See OVERHEDGE.md,
// "Decision alerts".
import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { defineMethod } from '../runtime/rpc/core'
import type { NotificationSettings } from '#shared/notifications/notification-settings-types'
import { loadDecisionSoundSelection, type DecisionSoundSelection } from './decision-sound-selection'
import {
  OVERHEDGE_DECISION_SOUND_METHOD,
  OverhedgeDecisionSoundParams,
  type OverhedgeDecisionSound
} from '#shared/rpc-contract/overhedge-open-decisions-params'

const MAX_SOUND_BYTES = 10 * 1024 * 1024

/** The file to play, as upstream picks one, for the decision's own choice. */
export function decisionSoundPath(
  settings: NotificationSettings,
  selection: DecisionSoundSelection
): {
  path: string | null
  reason?: string
} {
  const id = settings.overhedgeDecisionSoundId
  if (id === 'same' || id === 'none') {
    return { path: null, reason: 'missing-path' }
  }
  return selection.getSelectedNotificationSoundPath({
    ...settings,
    customSoundId: id,
    customSoundPath: settings.overhedgeDecisionSoundPath
  })
}

export async function readDecisionSound(
  settings: NotificationSettings | undefined,
  options: {
    force?: boolean
    focusActive?: () => Promise<boolean>
    selection?: DecisionSoundSelection
  } = {}
): Promise<OverhedgeDecisionSound> {
  if (!settings) {
    return { ok: false, reason: 'missing-path' }
  }
  const selection = options.selection ?? (await loadDecisionSoundSelection())
  const focusActive = options.focusActive ?? selection?.isOrcaSilencedByFocus
  if (options.force !== true && focusActive && (await focusActive())) {
    return { ok: false, reason: 'focus-active' }
  }
  if (!selection) {
    return { ok: false, reason: 'missing-path' }
  }
  const selected = decisionSoundPath(settings, selection)
  if (!selected.path) {
    return { ok: false, reason: selected.reason ?? 'missing-path' }
  }
  const mimeType = selection.NOTIFICATION_SOUND_MIME_BY_EXTENSION.get(
    extname(selected.path).toLowerCase()
  )
  if (!mimeType) {
    return { ok: false, reason: 'unsupported-type' }
  }
  try {
    const info = await stat(selected.path)
    if (!info.isFile()) {
      return { ok: false, reason: 'invalid-path' }
    }
    if (info.size > MAX_SOUND_BYTES) {
      return { ok: false, reason: 'too-large' }
    }
    const data = await readFile(selected.path)
    return { ok: true, mimeType, base64: data.toString('base64'), path: selected.path }
  } catch {
    return { ok: false, reason: 'read-failed' }
  }
}

export const DECISION_SOUND_METHODS = [
  defineMethod({
    name: OVERHEDGE_DECISION_SOUND_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: OverhedgeDecisionSoundParams,
    handler: async (params, ctx): Promise<OverhedgeDecisionSound> =>
      readDecisionSound(ctx.runtime.parts.host.requireStore().getSettings().notifications, {
        force: params.force
      })
  })
]
