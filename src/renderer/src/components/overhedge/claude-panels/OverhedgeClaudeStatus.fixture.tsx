// Overhedge: the `/status` panel against a stand-in `agentSession.claudeStatus` answer, for a chat
// whose Claude runs (with MCP servers in each state) and for one at rest. Synthetic account only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeClaudeStatus } from '../../../../../shared/rpc-contract/overhedge-claude-status-params'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { resetClaudeStatusClientForTests } from './claude-status-client'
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

async function loaded(frame: HTMLElement): Promise<void> {
  await waitForElement(frame.ownerDocument, 'dl')
  await nextFrames()
}

function fixture(status: OverhedgeClaudeStatus, width: number) {
  return defineFixture({
    width,
    setup: setupWith(status),
    render: () => <OverhedgeClaudePanelsHost />,
    interact: loaded
  })
}

export const runningNarrow = fixture(RUNNING, 320)
export const runningMedium = fixture(RUNNING, 720)
export const runningWide = fixture(RUNNING, 1240)
export const restingNarrow = fixture(RESTING, 320)
export const restingMedium = fixture(RESTING, 720)
export const restingWide = fixture(RESTING, 1240)
