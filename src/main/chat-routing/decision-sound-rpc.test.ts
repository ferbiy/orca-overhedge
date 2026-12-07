import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../ipc/notifications/notification-sound-selection', () => ({
  NOTIFICATION_SOUND_MIME_BY_EXTENSION: new Map([['.mp3', 'audio/mpeg']]),
  getSelectedNotificationSoundPath: (settings: {
    customSoundId: string
    customSoundPath: string | null
  }) =>
    settings.customSoundId === 'custom'
      ? { path: settings.customSoundPath }
      : { path: `/built-in/${settings.customSoundId}.mp3` }
}))
vi.mock('../notifications/notification-focus-state', () => ({
  isNotificationFocusActive: async () => false
}))

import { getDefaultNotificationSettings } from '../../shared/notifications/notification-settings-defaults'
import { decisionSoundPath, readDecisionSound } from './decision-sound-rpc'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

const settings = (overrides: object) => ({ ...getDefaultNotificationSettings(), ...overrides })

describe('decision sound', () => {
  it('has no file of its own for "same" and "off"', () => {
    expect(decisionSoundPath(settings({ overhedgeDecisionSoundId: 'same' })).path).toBeNull()
    expect(decisionSoundPath(settings({ overhedgeDecisionSoundId: 'none' })).path).toBeNull()
  })

  it('picks a built-in by its id, whatever the shared sound is', () => {
    expect(
      decisionSoundPath(settings({ overhedgeDecisionSoundId: 'sonar', customSoundId: 'ding' })).path
    ).toBe('/built-in/sonar.mp3')
  })

  it('reads the own file from this computer settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'decision-sound-'))
    dirs.push(dir)
    const file = join(dir, 'ask.mp3')
    writeFileSync(file, Buffer.from([1, 2, 3]))
    const sound = await readDecisionSound(
      settings({ overhedgeDecisionSoundId: 'custom', overhedgeDecisionSoundPath: file })
    )
    expect(sound).toEqual({ ok: true, mimeType: 'audio/mpeg', base64: 'AQID', path: file })
  })

  it('stays quiet under macOS Focus unless it is a test', async () => {
    const focusActive = async () => true
    expect(
      await readDecisionSound(settings({ overhedgeDecisionSoundId: 'sonar' }), { focusActive })
    ).toEqual({ ok: false, reason: 'focus-active' })
  })
})
