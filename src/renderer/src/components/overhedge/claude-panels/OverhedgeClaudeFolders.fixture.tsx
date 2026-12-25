// Overhedge: the `/add-dir` panel against stand-in `agentSession.claudeFolders` answers: a running
// chat with two added folders and Orca's launch folders after a successful add, a refused add, a
// chat at rest, and the real dialog opened by `/add-dir <path>` with the path in its field.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeClaudeFolders } from '../../../../../shared/rpc-contract/overhedge-claude-folders-params'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { OverhedgeClaudeFoldersView } from './OverhedgeClaudeFoldersView'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { resetClaudePanelReadsForTests } from './claude-panel-read'
import {
  nextFrames,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const RUNNING: OverhedgeClaudeFolders = {
  sessionId: 'fixture-folders-chat',
  cwd: '/Users/dev/orca/workspaces/maestro-api',
  added: ['/Users/dev/orca/workspaces/maestro-web', '/Users/dev/shared/design-tokens'],
  fromLaunch: ['/Users/dev/Library/Application Support/orca/agent-session-attachments'],
  running: true,
  message: 'Claude can now read and edit /Users/dev/shared/design-tokens in this chat.'
}

const REFUSED: OverhedgeClaudeFolders = {
  ...RUNNING,
  message: '/Users/dev/notes.txt is not a folder on the computer this chat runs on.',
  refused: true
}

const RESTING: OverhedgeClaudeFolders = {
  sessionId: 'fixture-folders-resting',
  cwd: '/home/dev/projects/notes',
  added: [],
  fromLaunch: [],
  running: false
}

function Inline({ folders }: { folders: OverhedgeClaudeFolders }): React.JSX.Element {
  return (
    <div className="bg-background p-4">
      <div className="rounded-lg border border-border bg-background p-4">
        <OverhedgeClaudeFoldersView
          view={{ kind: 'answer', value: folders }}
          onAdd={() => {}}
          onRemove={() => {}}
        />
      </div>
    </div>
  )
}

export const narrow = defineFixture({ width: 320, render: () => <Inline folders={RUNNING} /> })
export const medium = defineFixture({ width: 720, render: () => <Inline folders={RUNNING} /> })
export const wide = defineFixture({ width: 1240, render: () => <Inline folders={RUNNING} /> })
export const refused = defineFixture({ width: 720, render: () => <Inline folders={REFUSED} /> })
export const resting = defineFixture({ width: 720, render: () => <Inline folders={RESTING} /> })

/** The real dialog, as `/add-dir /Users/dev/orca/workspaces/maestro-docs` opens it. */
export const dialog = defineFixture({
  width: 1240,
  setup: () => {
    closeOverhedgeClaudePanel()
    resetClaudePanelReadsForTests()
    stubOverhedgeRuntime({
      'agentSession.claudeFolders': () => ({ ...RUNNING, message: undefined })
    })
    openOverhedgeClaudePanel({
      panel: 'add-dir',
      sessionId: RUNNING.sessionId,
      target: { kind: 'local' },
      argument: '/Users/dev/orca/workspaces/maestro-docs'
    })
  },
  render: () => <OverhedgeClaudePanelsHost />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, 'form')
    await nextFrames()
  }
})
