// Overhedge: a Claude chat's `/` menu with Claude Code's terminal-only commands listed as
// "Not in chat: ...", and the rows Orca writes in the transcript when one is sent (the pointer, the
// settings guard, /rename and /fast). Built from the real table and the real status-row mapping.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatPickerMenu } from '@/components/native-chat/composer/pickers/NativeChatAutocompleteMenus'
import { NativeChatNoticeRow } from '@/components/native-chat/messages/notices/NativeChatNoticeRow'
import { nativeChatAppearanceStyle } from '@/components/native-chat/appearance/native-chat-appearance-style'
import type { NativeChatPickerItem } from '../../../../../shared/native-chat/input/composer/native-chat-picker-items'
import { structuredAgentSessionStatusBlock } from '../../../../../shared/agent-session/view/structured-agent-session-status-block'
import {
  CLAUDE_TUI_ONLY_COMMANDS,
  claudeTuiOnlyMenuDescription,
  claudeSettingsGuardNotice,
  claudeTuiOnlyNotice,
  findClaudeTuiOnlyCommand
} from '../../../../../shared/chat-routing/claude-chat-commands'

const headless: { name: string; description: string; argumentHint?: string }[] = [
  { name: 'compact', description: 'Free up context by summarizing the conversation so far' },
  { name: 'context', description: 'Show current context usage' },
  { name: 'rename', description: 'Rename the current conversation', argumentHint: '[name]' }
]

const notInChat: { name: string; description: string; argumentHint?: string }[] =
  CLAUDE_TUI_ONLY_COMMANDS.flatMap((entry) => {
    const description = claudeTuiOnlyMenuDescription(entry)
    return description ? [{ name: entry.name, description }] : []
  })

function CommandMenu(): React.JSX.Element {
  return (
    <div
      className="native-chat-appearance bg-chat-canvas p-4 pt-[26rem]"
      style={nativeChatAppearanceStyle({})}
    >
      <div className="relative h-6">
        <NativeChatPickerMenu
          autocomplete={{
            mode: 'slash',
            query: '',
            triggerKey: '/:0',
            prefix: '/',
            dispatchable: true,
            grouped: false,
            commandsEnabled: true,
            skillsEnabled: true,
            skillStatus: 'ready',
            items: [...headless, ...notInChat].map((command): NativeChatPickerItem => ({
              kind: 'command',
              id: command.name,
              name: command.name,
              token: `/${command.name}`,
              description: command.description,
              ...(command.argumentHint ? { argumentHint: command.argumentHint } : {}),
              skillCollision: false
            }))
          }}
          activeIndex={3}
          listboxId="overhedge-slash-menu"
          onChoose={() => {}}
          onRetry={() => {}}
        />
      </div>
    </div>
  )
}

const rows: { text: string; tone: string }[] = [
  {
    text: claudeTuiOnlyNotice('permissions', findClaudeTuiOnlyCommand('permissions')!),
    tone: 'notice'
  },
  { text: claudeTuiOnlyNotice('vim', findClaudeTuiOnlyCommand('vim')!), tone: 'notice' },
  { text: claudeSettingsGuardNotice('/config verbose=true'), tone: 'warning' },
  { text: 'Renamed this chat to "Release prep".', tone: 'notice' },
  { text: 'Fast mode is on for this chat.', tone: 'notice' }
]

function NoticeRows(): React.JSX.Element {
  return (
    <div
      className="native-chat-appearance space-y-3 bg-chat-pane p-4"
      style={nativeChatAppearanceStyle({})}
    >
      {rows.map((row) => (
        <NativeChatNoticeRow
          key={row.text}
          agentName="Claude"
          block={structuredAgentSessionStatusBlock({
            kind: 'status',
            text: row.text,
            tone: row.tone
          })}
        />
      ))}
    </div>
  )
}

export const menuWide = defineFixture({ width: 640, render: () => <CommandMenu /> })
export const menuNarrow = defineFixture({ width: 360, render: () => <CommandMenu /> })
export const noticesWide = defineFixture({ width: 640, render: () => <NoticeRows /> })
export const noticesNarrow = defineFixture({ width: 360, render: () => <NoticeRows /> })
