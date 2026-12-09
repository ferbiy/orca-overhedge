// Overhedge: the `/export` panel against stand-in `agentSession.claudeExport` answers: a chat ready to
// export, one just saved (with Open), a refused save, a chat too large to copy, an empty chat, and
// the real dialog opened by `/export release-notes.txt` with the name in its field.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeClaudeExport } from '../../../../../shared/rpc-contract/overhedge-claude-export-params'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { OverhedgeClaudeExportView } from './OverhedgeClaudeExportView'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { resetClaudePanelReadsForTests } from './claude-panel-read'
import {
  nextFrames,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const READY: OverhedgeClaudeExport = {
  sessionId: 'fixture-export-chat',
  cwd: '/Users/dev/orca/workspaces/maestro-api',
  messages: 42,
  bytes: 186_420,
  shortened: 2,
  truncated: false,
  fileName: '2026-12-06-fix-the-flaky-checkout-test.txt',
  text: '[user] Fix the flaky checkout test'
}

const SAVED: OverhedgeClaudeExport = {
  ...READY,
  savedPath: '/Users/dev/orca/workspaces/maestro-api/2026-12-06-fix-the-flaky-checkout-test.txt',
  message:
    'Saved this conversation to /Users/dev/orca/workspaces/maestro-api/2026-12-06-fix-the-flaky-checkout-test.txt.'
}

const REFUSED: OverhedgeClaudeExport = {
  ...READY,
  refused: true,
  message:
    "2026-12-06-fix-the-flaky-checkout-test.txt already exists in this chat's folder. Pick another name."
}

const LARGE: OverhedgeClaudeExport = {
  sessionId: 'fixture-export-large',
  cwd: '/home/dev/projects/monorepo',
  messages: 1318,
  bytes: 9_800_000,
  shortened: 37,
  truncated: true,
  fileName: '2026-11-30-migrate-the-billing-service.txt'
}

const EMPTY: OverhedgeClaudeExport = {
  sessionId: 'fixture-export-empty',
  cwd: '/home/dev/projects/notes',
  messages: 0,
  bytes: 60,
  shortened: 0,
  truncated: false,
  fileName: '2026-12-06-conversation.txt',
  text: ''
}

function Inline({ result }: { result: OverhedgeClaudeExport }): React.JSX.Element {
  return (
    <div className="bg-background p-4">
      <div className="rounded-lg border border-border bg-background p-4">
        <OverhedgeClaudeExportView
          view={{ kind: 'answer', value: result }}
          onCopy={() => {}}
          onSave={() => {}}
          onOpen={() => {}}
        />
      </div>
    </div>
  )
}

export const narrow = defineFixture({ width: 320, render: () => <Inline result={SAVED} /> })
export const medium = defineFixture({ width: 720, render: () => <Inline result={SAVED} /> })
export const wide = defineFixture({ width: 1240, render: () => <Inline result={SAVED} /> })
export const ready = defineFixture({ width: 720, render: () => <Inline result={READY} /> })
export const refused = defineFixture({ width: 720, render: () => <Inline result={REFUSED} /> })
export const large = defineFixture({ width: 720, render: () => <Inline result={LARGE} /> })
export const empty = defineFixture({ width: 320, render: () => <Inline result={EMPTY} /> })

/** The real dialog, as `/export release-notes.txt` opens it. */
export const dialog = defineFixture({
  width: 1240,
  setup: () => {
    closeOverhedgeClaudePanel()
    resetClaudePanelReadsForTests()
    stubOverhedgeRuntime({
      'agentSession.claudeExport': () => READY
    })
    openOverhedgeClaudePanel({
      panel: 'export',
      sessionId: READY.sessionId,
      target: { kind: 'local' },
      argument: 'release-notes.txt'
    })
  },
  render: () => <OverhedgeClaudePanelsHost />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, 'form')
    await nextFrames()
  }
})
