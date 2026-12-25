// Overhedge: the `/help` panel for a Claude chat whose catalog has Claude Code built-ins, a user
// command, plugin commands, skills and Orca's rows. Inline at three widths, plus the real dialog.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { AgentSessionSlashCommand } from '../../../../../shared/agent-session/agent-session-wire'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { OverhedgeClaudeHelpView } from './OverhedgeClaudeHelpView'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { nextFrames, waitForElement } from '../fixture-support/overhedge-fixture-runtime'

const CATALOG: AgentSessionSlashCommand[] = [
  { name: 'compact', kind: 'command', builtin: true },
  { name: 'context', kind: 'command', builtin: true, description: 'Show current context usage' },
  {
    name: 'output-style',
    kind: 'command',
    builtin: true,
    description: 'List output styles or switch to one',
    argumentHint: '[style]'
  },
  {
    name: 'security-review',
    kind: 'command',
    builtin: true,
    description: 'Complete a security review of the pending changes on the current branch'
  },
  {
    name: 'deploy',
    kind: 'command',
    description: 'Deploy the app to an environment',
    argumentHint: '<env>'
  },
  { name: 'commit-commands:commit', kind: 'command', description: 'Create a git commit' },
  { name: 'pdf', kind: 'skill', description: 'Read, fill and split PDF files' },
  { name: 'dataviz', kind: 'skill', description: 'Design guidance for charts and dashboards' }
]

function Inline({ query = '' }: { query?: string }): React.JSX.Element {
  return (
    <div className="bg-background p-4">
      <div className="rounded-lg border border-border bg-background p-4">
        <OverhedgeClaudeHelpView commands={CATALOG} onPick={() => {}} initialQuery={query} />
      </div>
    </div>
  )
}

export const narrow = defineFixture({ width: 320, render: () => <Inline /> })
export const medium = defineFixture({ width: 720, render: () => <Inline /> })
export const wide = defineFixture({ width: 1240, render: () => <Inline /> })

// Filtered, so every group shows on one screen: Orca's, Claude Code's, yours, terminal only.
export const filteredNarrow = defineFixture({ width: 320, render: () => <Inline query="co" /> })
export const filteredMedium = defineFixture({ width: 720, render: () => <Inline query="co" /> })
export const filteredWide = defineFixture({ width: 1240, render: () => <Inline query="co" /> })

/** A filter that matches nothing, and a terminal-only command with its pointer. */
export const terminalOnly = defineFixture({ width: 720, render: () => <Inline query="permis" /> })
export const noMatch = defineFixture({ width: 320, render: () => <Inline query="zzz" /> })

/** The real dialog, opened the way `/help` opens it. */
export const dialog = defineFixture({
  width: 1240,
  setup: () => {
    closeOverhedgeClaudePanel()
    openOverhedgeClaudePanel({
      panel: 'help',
      sessionId: 'fixture-help-chat',
      target: { kind: 'local' },
      commands: CATALOG,
      insert: () => {}
    })
  },
  render: () => <OverhedgeClaudePanelsHost />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, 'section')
    await nextFrames()
  }
})
