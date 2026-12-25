// Overhedge: sidebar chat rows with open decisions (count badge + tinted row) beside rows without,
// in the compact rows the sidebar uses by default and the full rows of its "full" mode: plain,
// selected and hovered (hover is drawn the way the sidebar's hover rule draws it). Narrow (240) and
// wide (420) sidebars; light and dark come from the fixture theme.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { CompactAgentRow } from '../../sidebar/workspace-card/activity/worktree-card-compact-agent-row'
import DashboardAgentRow from '../../dashboard/DashboardAgentRow'
import type { DashboardAgentRow as AgentRowData } from '@/lib/agent-status/presentation/dashboard-agent-row'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { publishHostDecisions, resetDecisionAlertsStoreForTests } from './decision-alerts-store'

const WORKTREE = 'repo-1::/repos/orca'
const NOW = Date.UTC(2026, 11, 7, 10)

type Row = {
  id: string
  title: string
  message: string
  decisions: number
  selected?: true
  hovered?: true
  state?: 'done' | 'working'
}

const ROWS: Row[] = [
  {
    id: 'plain',
    title: 'Plan the table migration',
    message: 'Two things to settle.',
    decisions: 2
  },
  {
    id: 'selected',
    title: 'Release notes for 61',
    message: 'One question first.',
    decisions: 1,
    selected: true
  },
  {
    id: 'hovered',
    title: 'Fix the flaky checkout test',
    message: 'Pick a region.',
    decisions: 3,
    hovered: true
  },
  {
    id: 'none-selected',
    title: 'Review the sidebar spacing',
    message: 'Done.',
    decisions: 0,
    selected: true
  },
  {
    id: 'none',
    title: 'Port the CI cache',
    message: 'Reading the workflow.',
    decisions: 0,
    state: 'working'
  },
  {
    id: 'none-hovered',
    title: 'Rename the settings keys',
    message: 'Renamed all six.',
    decisions: 0,
    hovered: true
  }
]

function agentRow(row: Row, index: number): AgentRowData {
  const at = NOW - (index + 1) * 4 * 60_000
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the sidebar rows read only these fields.
  return {
    paneKey: chatPaneKey(`fixture-decision-${row.id}`),
    entry: {
      state: row.state ?? 'done',
      prompt: row.title,
      updatedAt: at,
      stateStartedAt: at,
      lastAssistantMessage: row.message,
      stateHistory: [],
      agentType: 'claude'
    },
    tab: { id: `tab-${row.id}`, worktreeId: WORKTREE, title: row.title, customTitle: null },
    agentType: 'claude',
    rowSource: 'live',
    state: row.state ?? 'done',
    startedAt: 0
  } as unknown as AgentRowData
}

function seed(): void {
  resetDecisionAlertsStoreForTests()
  for (const row of ROWS) {
    publishHostDecisions(
      `fixture-decision-${row.id}`,
      Array.from({ length: row.decisions }, (_, index) => ({
        id: `m-${row.id}#${index}`,
        messageId: `m-${row.id}`,
        question: `Question ${index + 1}?`
      }))
    )
  }
}

// The sidebar's own hover rule (.worktree-agent-row-hover:hover), applied without a pointer.
const HOVER_STYLE =
  '[data-fixture-hover] .worktree-agent-row-hover { background: var(--worktree-sidebar-accent); }'

const noop = (): void => {}

function Rows({ full }: { full?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 bg-worktree-sidebar p-2 text-worktree-sidebar-foreground">
      <style>{HOVER_STYLE}</style>
      {ROWS.map((row, index) => (
        <div key={row.id} data-fixture-hover={row.hovered ? '' : undefined}>
          {full ? (
            <DashboardAgentRow
              agent={agentRow(row, index)}
              now={NOW}
              onActivate={noop}
              onDismiss={noop}
              isFocusedPane={row.selected === true}
              stateDotSize="sm"
              hideExpand
              hideLineageConnectors
            />
          ) : (
            <CompactAgentRow
              agent={agentRow(row, index)}
              now={NOW}
              onActivate={noop}
              showModel={false}
              isFocusedPane={row.selected === true}
            />
          )}
        </div>
      ))}
    </div>
  )
}

export const compactRows240 = defineFixture({ width: 240, setup: seed, render: () => <Rows /> })
export const compactRows420 = defineFixture({ width: 420, setup: seed, render: () => <Rows /> })
export const fullRows240 = defineFixture({ width: 240, setup: seed, render: () => <Rows full /> })
export const fullRows420 = defineFixture({ width: 420, setup: seed, render: () => <Rows full /> })
