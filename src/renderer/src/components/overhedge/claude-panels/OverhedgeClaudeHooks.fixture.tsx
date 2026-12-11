// Overhedge: the `/hooks` panel against a stand-in `agentSession.claudeHooks` answer: hooks from
// the account's settings, a project file and a plugin, an unreadable local file, and a chat whose
// settings turn every hook off. Inline at three widths, plus the real dialog.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeClaudeHooks } from '../../../../../shared/rpc-contract/overhedge-claude-hooks-params'
import { OverhedgeClaudePanelsHost } from './OverhedgeClaudePanelsHost'
import { OverhedgeClaudeHooksView } from './OverhedgeClaudeHooksView'
import { closeOverhedgeClaudePanel, openOverhedgeClaudePanel } from './claude-panels-open'
import { resetClaudePanelReadsForTests } from './claude-panel-read'
import {
  nextFrames,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const USER = '/Users/dev/.claude-work/settings.json'
const PROJECT = '/Users/dev/orca/workspaces/maestro-api/.claude/settings.json'
const LOCAL = '/Users/dev/orca/workspaces/maestro-api/.claude/settings.local.json'
const PLUGIN = '/Users/dev/.claude-work/plugins/cache/orca-native-chat/hooks/hooks.json'

const HOOKS: OverhedgeClaudeHooks = {
  sessionId: 'fixture-hooks-chat',
  hooks: [
    {
      event: 'PreToolUse',
      matcher: 'Bash',
      type: 'command',
      detail: '"$CLAUDE_PROJECT_DIR"/.claude/hooks/block-installs-on-mac.sh',
      timeout: 10,
      scope: 'project',
      path: PROJECT
    },
    {
      event: 'PreToolUse',
      matcher: 'Edit|Write',
      type: 'command',
      detail: 'node ~/.claude/hooks/format-on-save.mjs --check',
      scope: 'user',
      path: USER
    },
    {
      event: 'SessionStart',
      type: 'command',
      detail: 'orca hooks session-start --agent claude',
      scope: 'plugin',
      path: PLUGIN,
      plugin: 'orca-native-chat'
    },
    {
      event: 'Stop',
      type: 'prompt',
      detail:
        'Before stopping, check that every task in the todo list is done; if not, keep working.',
      scope: 'user',
      path: USER
    }
  ],
  sources: [
    { scope: 'user', path: USER, exists: true, count: 2 },
    { scope: 'project', path: PROJECT, exists: true, count: 1 },
    {
      scope: 'local',
      path: LOCAL,
      exists: true,
      count: 0,
      error: 'Unexpected token n in JSON at position 2'
    },
    { scope: 'plugin', path: PLUGIN, exists: true, count: 1, plugin: 'orca-native-chat' }
  ]
}

const DISABLED: OverhedgeClaudeHooks = {
  sessionId: 'fixture-hooks-off',
  allDisabled: true,
  hooks: [],
  sources: [
    { scope: 'managed', path: '/etc/claude-code/managed-settings.json', exists: false, count: 0 },
    {
      scope: 'user',
      path: '/home/dev/.claude/settings.json',
      exists: true,
      count: 0,
      disablesAll: true
    }
  ]
}

function Inline({ hooks }: { hooks: OverhedgeClaudeHooks }): React.JSX.Element {
  return (
    <div className="bg-background p-4">
      <div className="rounded-lg border border-border bg-background p-4">
        <OverhedgeClaudeHooksView view={{ kind: 'answer', value: hooks }} onOpen={() => {}} />
      </div>
    </div>
  )
}

export const narrow = defineFixture({ width: 320, render: () => <Inline hooks={HOOKS} /> })
export const medium = defineFixture({ width: 720, render: () => <Inline hooks={HOOKS} /> })
export const wide = defineFixture({ width: 1240, render: () => <Inline hooks={HOOKS} /> })
export const allOff = defineFixture({ width: 720, render: () => <Inline hooks={DISABLED} /> })

/** The real dialog, opened the way `/hooks` opens it, against a stand-in answer. */
export const dialog = defineFixture({
  width: 1240,
  setup: () => {
    closeOverhedgeClaudePanel()
    resetClaudePanelReadsForTests()
    stubOverhedgeRuntime({ 'agentSession.claudeHooks': () => HOOKS })
    openOverhedgeClaudePanel({
      panel: 'hooks',
      sessionId: HOOKS.sessionId,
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
