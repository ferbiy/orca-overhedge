// Overhedge: the `/status` panel against a stand-in `agentSession.claudeStatus` answer, for a chat
// whose Claude runs (with MCP servers in each state) and for one at rest. Synthetic account only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeClaudeStatus } from '../../../../../shared/rpc-contract/overhedge-claude-status-params'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { resetClaudeStatusClientForTests } from './claude-status-client'
import { OverhedgeClaudeStatusView } from './OverhedgeClaudeStatusView'
import {
  nextFrames,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const RUNNING: OverhedgeClaudeStatus = {
  sessionId: '7ce50d83-2418-4455-9e7c-ce8ee2238807',
  running: true,
  version: '2.1.333',
  model: 'claude-opus-5-5',
  chosenModel: 'opus',
  effort: 'high',
  permissionMode: 'acceptEdits',
  account: { email: 'dev@example.com', plan: 'max', organization: 'Example Org' },
  orcaAccount: 'work@example.com',
  cwd: '/Users/dev/orca/workspaces/maestro-api/a-rather-long-worktree-folder-name',
  additionalDirectories: ['/Users/dev/shared/design-tokens'],
  outputStyle: 'default',
  claudeSessionId: '4ca2fc61-9767-41de-af65-d89b7f4f43df',
  configDir: '/Users/dev/.claude-work',
  mcpServers: [
    { name: 'github', status: 'connected', source: 'user' },
    { name: 'claude.ai Gmail', status: 'needs-auth', source: 'claudeai' },
    { name: 'postgres-staging', status: 'failed', source: 'project' },
    { name: 'linear', status: 'pending' }
  ]
}

const RESTING: OverhedgeClaudeStatus = {
  sessionId: 'b1f0e3a2-0000-4000-8000-000000000002',
  running: false,
  chosenModel: 'sonnet',
  effort: 'medium',
  permissionMode: 'default',
  orcaAccount: 'team@example.com',
  cwd: '/home/dev/projects/notes'
}

function setupWith(status: OverhedgeClaudeStatus): () => void {
  return () => {
    closeOverhedgeClaudePanel()
    resetClaudeStatusClientForTests()
    stubOverhedgeRuntime({ 'agentSession.claudeStatus': () => status })
    openOverhedgeClaudePanel({
      panel: 'status',
      sessionId: status.sessionId,
      target: { kind: 'local' },
      ...(status.running ? { openMcp: () => {} } : {})
    })
  }
}

/** The panel's body at a given width: the dialog itself is fixed to the window, so the narrow and
 *  medium layouts are shown inline in a frame as wide as the dialog would be. */
function Inline({ status }: { status: OverhedgeClaudeStatus }): React.JSX.Element {
  return (
    <div className="bg-background p-4">
      <div className="rounded-lg border border-border bg-background p-4">
        <OverhedgeClaudeStatusView
          view={{ kind: 'answer', status }}
          {...(status.running ? { openMcp: () => {} } : {})}
        />
      </div>
    </div>
  )
}

function inline(status: OverhedgeClaudeStatus, width: number) {
  return defineFixture({ width, render: () => <Inline status={status} /> })
}

export const runningNarrow = inline(RUNNING, 320)
export const runningMedium = inline(RUNNING, 720)
export const runningWide = inline(RUNNING, 1240)
export const restingNarrow = inline(RESTING, 320)
export const restingMedium = inline(RESTING, 720)
export const restingWide = inline(RESTING, 1240)

/** The real dialog, opened the way `/status` opens it, against a stand-in answer. */
export const dialog = defineFixture({
  width: 1240,
  setup: setupWith(RUNNING),
  render: () => <OverhedgeClaudePanelsHost />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, 'dl')
    await nextFrames()
  }
})
