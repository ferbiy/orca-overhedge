// Overhedge: the person's own message with open-chat mentions drawn as chips, at 320, 720 and
// 1240 px. Synthetic chats and session ids only. See OVERHEDGE.md, "Open-chat mention chips".
import { defineFixture, type ComponentFixture } from '../../../component-fixtures/component-fixture'
import { executionHostIdForStructuredTarget } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { AppState } from '../../../store/types'
import { MessageRow } from '../messages/rows/NativeChatMessageRow'
import {
  encodeOpenChatHostKey,
  openChatReferenceNote,
  type OpenChatPillFacts
} from './open-chat-reference'
import {
  nextFrames,
  waitForElement
} from '../../overhedge/fixture-support/overhedge-fixture-runtime'

const VIDEO = 'orca_session_id:claude_d23d5ddc_ba04_4cbb_9b74_56f1f6d63d47'
const REVIEW = 'orca_session_id:codex_00000001_a'
const LONG = 'orca_session_id:claude_7f3c0000_a'
const FAR = 'orca_session_id:claude_594cc7a4'

const HERE: OpenChatPillFacts = {
  host: 'local',
  hostLabel: 'this Mac',
  workspace: 'FUTURE',
  kind: 'chat',
  agent: 'claude'
}

const note = (label: string, address: string, facts: OpenChatPillFacts = HERE): string =>
  openChatReferenceNote(label, { address, hostKey: encodeOpenChatHostKey(facts) })!

const message = (body: string, ...notes: string[]): string => `${body}\n\n${notes.join('\n')}`

// The founder's own message, sent before chips existed: it must draw as a chip too.
const ONE = message(
  'це ти сам придумав чи тобі @video так сказав?',
  `${note('video', VIDEO)}`.replace(
    /\]$/,
    '; while its Claude runs it is also the Claude Code session "video" here, so SendMessage to "video" reaches it too]'
  )
)
const TWO = message(
  'Ask @video and @review bot to agree on the cut list before Friday.',
  note('video', VIDEO),
  note('review bot', REVIEW, { ...HERE, agent: 'codex', workspace: 'overhedge-api' })
)
const WITH_FILE = message(
  'Compare @video with @src/renderer/src/components/native-chat/open-chat-mentions/open-chat-reference.ts and tell me what differs.',
  note('video', VIDEO)
)
const UNREACHABLE = message(
  'Did @MAESTRO finish the migration?',
  note('MAESTRO', FAR, {
    host: 'runtime:e9',
    on: 'gpu-box',
    hostLabel: 'gpu-box',
    workspace: 'maestro',
    kind: 'chat',
    agent: 'claude'
  })
)
const LONG_NAME = message(
  'Hand this to @weekly investor update draft with all the numbers from November and the hiring plan please',
  note('weekly investor update draft with all the numbers from November and the hiring plan', LONG)
)

// The video chat is open in a tab here, so its chip is a link; the others are not open.
const store: Partial<AppState> = {
  unifiedTabsByWorktree: {
    'fixture-wt': [
      {
        id: 'fixture-video-tab',
        worktreeId: 'fixture-wt',
        groupId: 'fixture-group',
        contentType: 'agent-session',
        entityId: VIDEO.slice('orca_session_id:'.length),
        executionHostId: executionHostIdForStructuredTarget({ kind: 'local' }),
        label: 'video',
        customLabel: null,
        color: null,
        sortOrder: 0,
        createdAt: 0
      }
    ]
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a fixture tab with the fields the chip and tab code read
  } as unknown as AppState['unifiedTabsByWorktree']
}

function Row({ id, text }: { id: string; text: string }): React.JSX.Element {
  return (
    <MessageRow
      message={{
        id,
        role: 'user',
        timestamp: 0,
        source: 'transcript',
        blocks: [{ type: 'text', text }]
      }}
      expandSignal={false}
      onScrollMessageToTop={() => {}}
    />
  )
}

function All(): React.JSX.Element {
  return (
    <div className="native-chat-appearance space-y-4 p-4">
      <Row id="one" text={ONE} />
      <Row id="two" text={TWO} />
      <Row id="file" text={WITH_FILE} />
      <Row id="unreachable" text={UNREACHABLE} />
      <Row id="long" text={LONG_NAME} />
    </div>
  )
}

const at = (width: number): ComponentFixture =>
  defineFixture({ width, store, render: () => <All /> })

export const chips320 = at(320)
export const chips720 = at(720)
export const chips1240 = at(1240)

// Hover and keyboard focus show what and where the chat is; an unreachable chip says why.
const tooltipOf = (row: string, width: number): ComponentFixture =>
  defineFixture({
    width,
    store,
    render: () => (
      <div className="native-chat-appearance p-4 pt-24">
        <Row id={row} text={row === 'one' ? ONE : UNREACHABLE} />
      </div>
    ),
    interact: async (frame) => {
      const chip = await waitForElement<HTMLElement>(frame, '[data-overhedge-open-chat-chip]')
      // Keyboard focus opens the tooltip (pointer focus is ignored on purpose).
      chip.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      chip.focus()
      await waitForElement(frame.ownerDocument, '[data-slot="tooltip-content"]')
      await nextFrames()
    }
  })

export const tooltipOpen720 = tooltipOf('one', 720)
export const tooltipUnreachable720 = tooltipOf('unreachable', 720)
export const tooltipUnreachable320 = tooltipOf('unreachable', 320)
