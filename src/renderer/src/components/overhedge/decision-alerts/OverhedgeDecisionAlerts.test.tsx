// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDefaultNotificationSettings } from '../../../../../shared/notifications/notification-settings-defaults'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { OverhedgeDecisionSettings } from './OverhedgeDecisionSettings'
import { OverhedgeDecisionRowBadge } from './OverhedgeDecisionRowBadge'
import { OverhedgeDecisionDot, decisionSessionIds } from './OverhedgeDecisionPillDot'
import {
  publishHostDecisions,
  publishLocalDecisionCount,
  resetDecisionAlertsStoreForTests,
  useDecisionTotal
} from './decision-alerts-store'

afterEach(() => {
  cleanup()
  resetDecisionAlertsStoreForTests()
})

const decision = (id: string) => ({ id, messageId: id, question: `${id}?` })

describe('decision settings', () => {
  it('turns decision alerts and "Only decisions" on and off', () => {
    const onUpdate = vi.fn(async () => {})
    render(
      <OverhedgeDecisionSettings
        notificationSettings={getDefaultNotificationSettings()}
        onUpdate={onUpdate}
      />
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Decisions' }))
    expect(onUpdate).toHaveBeenLastCalledWith({ overhedgeDecisionAlerts: false })
    fireEvent.click(screen.getByRole('switch', { name: 'Only decisions from chats' }))
    expect(onUpdate).toHaveBeenLastCalledWith({ overhedgeOnlyDecisions: true })
  })

  it('disables the sound when decision alerts are off', () => {
    render(
      <OverhedgeDecisionSettings
        notificationSettings={{
          ...getDefaultNotificationSettings(),
          overhedgeDecisionAlerts: false
        }}
        onUpdate={vi.fn(async () => {})}
      />
    )
    expect(screen.getByRole('button', { name: 'Test' }).hasAttribute('disabled')).toBe(true)
  })
})

describe('sidebar decision badge', () => {
  it('shows the host count, follows the open chat, and clears when answered', () => {
    const { container } = render(<OverhedgeDecisionRowBadge paneKey={chatPaneKey('s1')} />)
    const badge = () => container.querySelector('[data-overhedge-decision-badge]')
    expect(badge()).toBeNull()
    act(() => publishHostDecisions('s1', [decision('a#0'), decision('a#1')]))
    expect(badge()?.textContent).toBe('2')
    act(() => publishLocalDecisionCount('s1', 1))
    expect(badge()?.textContent).toBe('1')
    act(() => publishLocalDecisionCount('s1', 0))
    expect(badge()).toBeNull()
    act(() => publishLocalDecisionCount('s1', null))
    expect(badge()?.textContent).toBe('2')
    act(() => publishHostDecisions('s1', []))
    expect(badge()).toBeNull()
  })

  it('shows nothing on a terminal row', () => {
    const { container } = render(<OverhedgeDecisionRowBadge paneKey="tab-1:leaf-1" />)
    expect(container.innerHTML).toBe('')
  })
})

const PILL_SESSIONS = ['s1', 's2']

function PillDot() {
  return <OverhedgeDecisionDot count={useDecisionTotal(PILL_SESSIONS)} />
}

describe('collapsed pill decision dot', () => {
  it('shows while any chat under the card waits, and clears when all are answered', () => {
    const { container } = render(<PillDot />)
    const dot = () => container.querySelector('[data-overhedge-decision-dot]')
    expect(dot()).toBeNull()
    act(() => publishHostDecisions('s2', [decision('b#0')]))
    expect(dot()?.getAttribute('aria-label')).toBe('Waiting for your decision')
    act(() => publishHostDecisions('s1', [decision('a#0'), decision('a#1')]))
    expect(dot()?.getAttribute('aria-label')).toBe('3 decisions waiting for you')
    act(() => {
      publishHostDecisions('s1', [])
      publishHostDecisions('s2', [])
    })
    expect(dot()).toBeNull()
  })

  it('counts only chat rows, not terminal rows', () => {
    expect(decisionSessionIds([chatPaneKey('s1'), 'tab-1:leaf-1', chatPaneKey('s2')])).toEqual([
      's1',
      's2'
    ])
  })
})
