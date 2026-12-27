// Overhedge: the collapsed workspace card's agent pill with the decision dot (a chat under it waits
// for a decision) above the same pill without one. Narrow (240) and wide (420) sidebars; light and
// dark come from the fixture theme.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { CompactAgentSummaryButton } from '../../sidebar/workspace-card/activity/worktree-card-compact-agents'
import type { DashboardAgentRow as AgentRowData } from '@/lib/agent-status/presentation/dashboard-agent-row'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { OverhedgeDecisionDot } from './OverhedgeDecisionPillDot'

const WORKTREE = 'repo-1::/repos/orca'
const NOW = Date.UTC(2026, 11, 7, 10)

function agentRow(id: string, state: 'done' | 'working'): AgentRowData {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the pill reads only these fields.
  return {
    paneKey: chatPaneKey(`fixture-pill-${id}`),
    entry: {
      state,
      prompt: id,
      updatedAt: NOW,
      stateStartedAt: NOW,
      stateHistory: [],
      agentType: 'claude'
    },
    tab: { id: `tab-${id}`, worktreeId: WORKTREE, title: id, customTitle: null },
    agentType: 'claude',
    rowSource: 'live',
    state,
    startedAt: 0
  } as unknown as AgentRowData
}

const AGENTS = [
  agentRow('a', 'done'),
  agentRow('b', 'done'),
  agentRow('c', 'working'),
  agentRow('d', 'done')
]
const noop = (): void => {}

function Pills() {
  return (
    <div className="flex flex-col gap-2 bg-worktree-sidebar p-2 pb-3 text-worktree-sidebar-foreground">
      <CompactAgentSummaryButton
        agents={AGENTS}
        subjectLabel="4 agents"
        expanded={false}
        onToggle={noop}
        overhedgeDecisionDot={<OverhedgeDecisionDot count={3} />}
      />
      <CompactAgentSummaryButton
        agents={AGENTS.slice(0, 2)}
        subjectLabel="2 agents"
        expanded={false}
        onToggle={noop}
        overhedgeDecisionDot={<OverhedgeDecisionDot count={1} />}
      />
      <CompactAgentSummaryButton
        agents={AGENTS}
        subjectLabel="4 agents"
        expanded={false}
        onToggle={noop}
        overhedgeDecisionDot={<OverhedgeDecisionDot count={0} />}
      />
    </div>
  )
}

export const collapsedPill240 = defineFixture({ width: 240, render: () => <Pills /> })
export const collapsedPill420 = defineFixture({ width: 420, render: () => <Pills /> })
