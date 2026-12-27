// @vitest-environment happy-dom
// Overhedge: the Team panel's rows (dimming, order, counts), the owner alert's de-duplication, and
// that the panel shows one row per orchestrator and only the opened one's thread. See
// OVERHEDGE.md, "Team orchestrators".
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  TeamOrchestratorStatus,
  TeamStatus
} from '../../../../../shared/overhedge-team/team-contract'
import { freshForYou, TEAM_DIM_AFTER_MS, teamRows } from './team-panel-model'
import { OverhedgeTeamPanelView, type OverhedgeTeamPanelViewProps } from './OverhedgeTeamPanelView'

afterEach(cleanup)

const NOW = Date.parse('2026-12-16T12:00:00Z')

function orchestrator(
  routeId: string,
  overrides: Partial<TeamOrchestratorStatus> = {}
): TeamOrchestratorStatus {
  return {
    routeId,
    chat: `${routeId}-orch`,
    project: routeId,
    owner: 'bob',
    state: 'active',
    lastActivityAt: NOW - 60_000,
    turnRunning: false,
    work: { source: 'summary', text: `${routeId} work` },
    openDecisions: [],
    scheduled: [],
    ...overrides
  }
}

const STATUS: TeamStatus = {
  you: 'alice',
  generatedAt: NOW,
  forYou: [],
  orchestrators: [
    orchestrator('zeta', { lastActivityAt: NOW - TEAM_DIM_AFTER_MS - 1 }),
    orchestrator('beta', { turnRunning: true, openDecisions: ['A?', 'B?'] }),
    orchestrator('gone', { state: 'unavailable', lastActivityAt: null }),
    orchestrator('alpha', { owner: 'alice' })
  ]
}

describe('team panel rows', () => {
  it('dims quiet and unavailable orchestrators and sinks them below active ones', () => {
    const rows = teamRows(STATUS, NOW)
    expect(rows.map((row) => [row.routeId, row.activity, row.dimmed])).toEqual([
      ['alpha', 'recent', false],
      ['beta', 'running', false],
      ['gone', 'unavailable', true],
      ['zeta', 'quiet', true]
    ])
    expect(rows.find((row) => row.routeId === 'beta')?.decisionCount).toBe(2)
    expect(rows.find((row) => row.routeId === 'alpha')?.ownedByYou).toBe(true)
  })

  it('announces a teammate message once', () => {
    const item = { id: 'xr_1', routeId: 'r', chat: 'c', from: 'bob', at: NOW, preview: 'p' }
    expect(freshForYou([item], new Set())).toEqual([item])
    expect(freshForYou([item], new Set(['xr_1']))).toEqual([])
  })
})

function view(overrides: Partial<OverhedgeTeamPanelViewProps> = {}) {
  const props: OverhedgeTeamPanelViewProps = {
    server: { id: 'srv', server: 'team-server', person: 'alice', endpoint: 'ws://x:1' },
    servers: [],
    onServer: () => {},
    load: { kind: 'ready', status: STATUS },
    now: NOW,
    selectedRouteId: null,
    onSelect: () => {},
    thread: null,
    draft: '',
    onDraft: () => {},
    onSend: () => {},
    sending: false,
    sendError: null,
    onRefresh: () => {},
    onAddServer: () => {},
    onRemoveServer: () => {},
    ...overrides
  }
  return render(<OverhedgeTeamPanelView {...props} />).container
}

describe('team panel', () => {
  it('shows one row per orchestrator, and a thread only for the opened one', () => {
    const closed = view()
    expect(closed.querySelectorAll('ul[aria-label] > li')).toHaveLength(4)
    expect(closed.textContent).not.toContain('secret reply')
    cleanup()
    const open = view({
      selectedRouteId: 'beta',
      thread: {
        kind: 'ready',
        thread: {
          routeId: 'beta',
          messages: [
            {
              id: 'xr_1',
              text: 'hello',
              at: NOW,
              state: 'answered',
              reply: { text: 'secret reply', at: NOW }
            }
          ]
        }
      }
    })
    expect(open.querySelector('[aria-current="true"]')?.textContent).toContain('beta')
    expect(open.textContent).toContain('secret reply')
    expect(open.textContent).toContain('A?')
  })
})
