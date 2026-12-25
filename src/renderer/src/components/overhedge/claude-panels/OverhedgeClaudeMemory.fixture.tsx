// Overhedge: the `/memory` panel against a stand-in `agentSession.claudeMemory` answer: a running
// chat with account, folder-above, project and auto memory files, and a resting one with only
// the places the files would go. Inline at three widths, a preview opened, and the real dialog.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeClaudeMemory } from '../../../../../shared/rpc-contract/overhedge-claude-memory-params'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { OverhedgeClaudeMemoryView } from './OverhedgeClaudeMemoryView'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { resetClaudePanelReadsForTests } from './claude-panel-read'
import {
  nextFrames,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const DAY = Date.UTC(2026, 11, 2, 12)

const RUNNING: OverhedgeClaudeMemory = {
  sessionId: 'fixture-memory-chat',
  cwd: '/Users/dev/orca/workspaces/maestro-api',
  files: [
    {
      scope: 'user',
      path: '/Users/dev/.claude-work/CLAUDE.md',
      exists: true,
      bytes: 2310,
      modifiedAt: DAY,
      preview:
        '# How I work\n\n- Run installs and tests on the build server, never on this Mac.\n- Commit in small conventional commits.\n- Ask before anything that is hard to undo.'
    },
    {
      scope: 'parent',
      path: '/Users/dev/orca/CLAUDE.md',
      exists: true,
      bytes: 512,
      modifiedAt: DAY - 86_400_000 * 9,
      preview: '# Orca workspaces\n\nEvery folder under workspaces/ is a git worktree.'
    },
    {
      scope: 'project',
      path: '/Users/dev/orca/workspaces/maestro-api/CLAUDE.md',
      exists: true,
      bytes: 9800,
      modifiedAt: DAY - 86_400_000,
      preview: '# maestro-api\n\nNode 24, pnpm. Tests: pnpm vitest.',
      previewTruncated: true
    },
    {
      scope: 'local',
      path: '/Users/dev/orca/workspaces/maestro-api/CLAUDE.local.md',
      exists: false
    }
  ],
  autoMemory: {
    dir: '/Users/dev/.claude-work/projects/-Users-dev-orca-workspaces-maestro-api/memory/',
    files: [
      {
        scope: 'auto',
        path: '/Users/dev/.claude-work/projects/-Users-dev-orca-workspaces-maestro-api/memory/MEMORY.md',
        exists: true,
        bytes: 402,
        modifiedAt: DAY,
        preview: '- [Build server](build-server.md) - heavy work runs on the server'
      },
      {
        scope: 'auto',
        path: '/Users/dev/.claude-work/projects/-Users-dev-orca-workspaces-maestro-api/memory/build-server.md',
        exists: true,
        bytes: 880,
        modifiedAt: DAY - 86_400_000 * 2
      }
    ],
    more: 4
  }
}

const RESTING: OverhedgeClaudeMemory = {
  sessionId: 'fixture-memory-resting',
  cwd: '/home/dev/projects/notes',
  files: [
    { scope: 'user', path: '/home/dev/.claude/CLAUDE.md', exists: false },
    { scope: 'project', path: '/home/dev/projects/notes/CLAUDE.md', exists: false },
    { scope: 'local', path: '/home/dev/projects/notes/CLAUDE.local.md', exists: false }
  ]
}

function Inline({ memory }: { memory: OverhedgeClaudeMemory }): React.JSX.Element {
  return (
    <div className="bg-background p-4">
      <div className="rounded-lg border border-border bg-background p-4">
        <OverhedgeClaudeMemoryView view={{ kind: 'answer', value: memory }} onOpen={() => {}} />
      </div>
    </div>
  )
}

export const runningNarrow = defineFixture({
  width: 320,
  render: () => <Inline memory={RUNNING} />
})
export const runningMedium = defineFixture({
  width: 720,
  render: () => <Inline memory={RUNNING} />
})
export const runningWide = defineFixture({ width: 1240, render: () => <Inline memory={RUNNING} /> })
export const resting = defineFixture({ width: 720, render: () => <Inline memory={RESTING} /> })

/** The account's CLAUDE.md with its preview open. */
export const previewOpen = defineFixture({
  width: 720,
  render: () => <Inline memory={RUNNING} />,
  interact: async (frame) => {
    const summary = await waitForElement<HTMLElement>(frame.ownerDocument, 'summary')
    summary.click()
    await nextFrames()
    // main.css animates <details> open; a shot before its end differs from run to run.
    const opening = summary.parentElement?.getAnimations({ subtree: true }) ?? []
    await Promise.allSettled(opening.map((animation) => animation.finished))
    await nextFrames()
  }
})

/** The real dialog, opened the way `/memory` opens it, against a stand-in answer. */
export const dialog = defineFixture({
  width: 1240,
  setup: () => {
    closeOverhedgeClaudePanel()
    resetClaudePanelReadsForTests()
    stubOverhedgeRuntime({ 'agentSession.claudeMemory': () => RUNNING })
    openOverhedgeClaudePanel({
      panel: 'memory',
      sessionId: RUNNING.sessionId,
      target: { kind: 'local' },
      openFile: () => {}
    })
  },
  render: () => <OverhedgeClaudePanelsHost />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, 'section')
    await nextFrames()
  }
})
