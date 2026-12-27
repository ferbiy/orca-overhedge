import { describe, expect, it } from 'vitest'
import {
  normalizeOverhedgeDecisionNotificationSettings,
  overhedgeDecisionBannerSilent,
  overhedgeDecisionNotificationDefaults,
  overhedgeNotificationAllowed
} from './decision-notification-settings'

const decision = {
  source: 'agent-task-complete',
  agentState: 'waiting',
  surface: 'agent-session' as const,
  attentionKey: 'overhedge-decision:s1:m#0'
}
const finished = {
  source: 'agent-task-complete',
  agentState: 'done',
  surface: 'agent-session' as const
}
const permission = {
  source: 'agent-task-complete',
  agentState: 'blocked',
  surface: 'agent-session' as const
}
const terminalDone = {
  source: 'agent-task-complete',
  agentState: 'done',
  surface: 'terminal' as const
}

describe('decision alert settings', () => {
  it('defaults: decisions on, everything else as upstream, the shared sound', () => {
    expect(overhedgeDecisionNotificationDefaults()).toEqual({
      overhedgeDecisionAlerts: true,
      overhedgeOnlyDecisions: false,
      overhedgeDecisionSoundId: 'same',
      overhedgeDecisionSoundPath: null
    })
  })

  it('keeps known values and drops anything else', () => {
    expect(
      normalizeOverhedgeDecisionNotificationSettings({
        overhedgeDecisionAlerts: false,
        overhedgeOnlyDecisions: true,
        overhedgeDecisionSoundId: 'sonar',
        overhedgeDecisionSoundPath: '/x/a.mp3'
      })
    ).toEqual({
      overhedgeDecisionAlerts: false,
      overhedgeOnlyDecisions: true,
      overhedgeDecisionSoundId: 'sonar',
      overhedgeDecisionSoundPath: '/x/a.mp3'
    })
    expect(
      normalizeOverhedgeDecisionNotificationSettings({
        overhedgeDecisionAlerts: 'yes',
        overhedgeDecisionSoundId: 'loud',
        overhedgeDecisionSoundPath: 3
      })
    ).toEqual(overhedgeDecisionNotificationDefaults())
  })

  it('a decision follows the Decisions switch, not the needs-input one', () => {
    expect(
      overhedgeNotificationAllowed(
        { enabled: true, overhedgeDecisionAlerts: true },
        decision,
        false
      )
    ).toBe(true)
    expect(
      overhedgeNotificationAllowed(
        { enabled: true, overhedgeDecisionAlerts: false },
        decision,
        true
      )
    ).toBe(false)
    expect(
      overhedgeNotificationAllowed(
        { enabled: false, overhedgeDecisionAlerts: true },
        decision,
        true
      )
    ).toBe(false)
  })

  it('"Only decisions" silences a chat finishing, never a prompt, a decision or a terminal', () => {
    const settings = { enabled: true, overhedgeOnlyDecisions: true, overhedgeDecisionAlerts: true }
    expect(overhedgeNotificationAllowed(settings, finished, true)).toBe(false)
    expect(overhedgeNotificationAllowed(settings, permission, true)).toBe(true)
    expect(overhedgeNotificationAllowed(settings, decision, true)).toBe(true)
    expect(overhedgeNotificationAllowed(settings, terminalDone, true)).toBe(true)
    expect(
      overhedgeNotificationAllowed({ ...settings, overhedgeOnlyDecisions: false }, finished, true)
    ).toBe(true)
    // Never turns on what upstream turned off.
    expect(overhedgeNotificationAllowed(settings, permission, false)).toBe(false)
  })

  it('mutes the banner sound only for a decision with its own sound', () => {
    expect(overhedgeDecisionBannerSilent(decision, { overhedgeDecisionSoundId: 'same' })).toBe(
      false
    )
    expect(overhedgeDecisionBannerSilent(decision, { overhedgeDecisionSoundId: 'ding' })).toBe(true)
    expect(overhedgeDecisionBannerSilent(decision, { overhedgeDecisionSoundId: 'none' })).toBe(true)
    expect(
      overhedgeDecisionBannerSilent(
        { attentionKey: 'agent-attention:s1' },
        { overhedgeDecisionSoundId: 'ding' }
      )
    ).toBe(false)
  })
})
