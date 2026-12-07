import { afterEach, describe, expect, it, vi } from 'vitest'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import {
  noteDecisionNotified,
  resetDecisionClicksForTests,
  showFirstOpenDecision,
  takeNotifiedSession
} from './decision-alerts-click'

afterEach(resetDecisionClicksForTests)

describe('opening a chat from a decision alert', () => {
  it('reacts once, only for a chat an alert was sent for, within the hour', () => {
    noteDecisionNotified('s1', 1000)
    expect(takeNotifiedSession(chatPaneKey('s2'), 2000)).toBeNull()
    expect(takeNotifiedSession(chatPaneKey('s1'), 2000)).toBe('s1')
    expect(takeNotifiedSession(chatPaneKey('s1'), 2000)).toBeNull()
    noteDecisionNotified('s1', 0)
    expect(takeNotifiedSession(chatPaneKey('s1'), 2 * 60 * 60 * 1000)).toBeNull()
    expect(takeNotifiedSession(undefined)).toBeNull()
  })

  it('waits for the chat to draw its panel, then shows the first open decision', async () => {
    const click = vi.fn()
    let tries = 0
    const shown = await showFirstOpenDecision('s1', {
      firstOpenId: () => (tries > 2 ? 'm#0' : null),
      findShowButton: (id) => (id === 'm#0' ? ({ click } as unknown as HTMLElement) : null),
      wait: async () => {
        tries += 1
      }
    })
    expect(shown).toBe(true)
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('gives up when the chat never shows a decision', async () => {
    const shown = await showFirstOpenDecision('s1', {
      firstOpenId: () => null,
      findShowButton: () => null,
      wait: async () => {}
    })
    expect(shown).toBe(false)
  })
})
