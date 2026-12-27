import { useState } from 'react'
import { PortalContainerContext } from '../ui/portal-container-context'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { NativeChatMessageList } from '../native-chat/NativeChatMessageList'
import { NativeChatPaneHeader } from '../native-chat/pane/actions/NativeChatPaneHeader'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import type {
  MessageBookmark,
  MessageBookmarkSnapshot
} from '../../../../shared/message-bookmarks/message-bookmark-contract'
import {
  nextFrames,
  pressTrigger,
  stubOverhedgeRuntime,
  typeInto,
  waitForElement
} from '../overhedge/fixture-support/overhedge-fixture-runtime'
import { MessageBookmarkScope } from './message-bookmark-scope'
import { openMessageBookmarks } from './message-bookmarks-open'
import { MessageBookmarksSheetHost } from './MessageBookmarksSheet'

const CHAT = 'fixture-chat'
const HOUR = 3_600_000
const NOW = Date.now()
// The transcript prints clock times, so a moving start would change every shot.
const CHAT_START = Date.UTC(2026, 0, 15, 9)

const TURNS = [
  [
    'How should we split the release checks?',
    'Two groups: fast checks on every push, and the packaged builds once a night.'
  ],
  ['Which one runs first?', 'The fast group. It takes about four minutes and blocks the rest.'],
  ['Write that down for the team', 'Done. The plan is in the notes, with the owner of each check.'],
  [
    'And the rollback steps?',
    'Keep the previous build for a week. To go back, install it over the new one.'
  ]
] as const

function chatRows(filler: number): NativeChatMessage[] {
  const later = Array.from(
    { length: filler },
    (_, index) => [`Follow-up ${index + 1}`, 'Noted, and added to the plan.'] as const
  )
  return [...TURNS, ...later].flatMap(([ask, reply], index): NativeChatMessage[] => {
    const timestamp = CHAT_START + index * HOUR
    return [
      {
        id: `u${index}`,
        role: 'user',
        source: 'transcript',
        timestamp,
        blocks: [{ type: 'text', text: ask }]
      },
      {
        id: `a${index}`,
        role: 'assistant',
        source: 'transcript',
        timestamp: timestamp + 60_000,
        blocks: [{ type: 'text', text: reply }]
      }
    ]
  })
}

function bookmark(
  id: string,
  sequence: number,
  preview: string,
  extra: Partial<MessageBookmark> = {}
): MessageBookmark {
  return {
    id,
    sessionId: CHAT,
    itemId: id,
    sequence,
    preview,
    createdAt: NOW - (20 - sequence) * HOUR,
    ...extra
  }
}

const IN_CHAT: MessageBookmarkSnapshot = {
  bookmarks: [
    bookmark('a0', 1, TURNS[0][1], { label: 'Release checks plan' }),
    bookmark('u1', 2, TURNS[1][0]),
    bookmark('a3', 7, TURNS[3][1]),
    bookmark('gone', 9, 'An answer that was rewound')
  ],
  chats: [
    { sessionId: CHAT, workspaceId: 'fixture-workspace', agent: 'claude', title: 'Release plan' }
  ],
  missing: ['gone']
}

const LONG =
  'Move the settings page to the new layout before the next release, then compare both themes'
const EVERYWHERE: MessageBookmarkSnapshot = {
  bookmarks: [
    ...IN_CHAT.bookmarks,
    bookmark('s1', 3, LONG, { sessionId: 'settings' }),
    bookmark('s2', 5, 'The empty state needs its own words', {
      sessionId: 'settings',
      label: 'Empty state copy'
    }),
    bookmark('d1', 1, 'Notes from the first import', { sessionId: 'deleted' })
  ],
  chats: [
    ...(IN_CHAT.chats ?? []),
    {
      sessionId: 'settings',
      workspaceId: 'fixture-workspace-2',
      agent: 'codex',
      title: 'Settings page'
    }
  ],
  missing: ['gone']
}

function serve(snapshot: MessageBookmarkSnapshot): void {
  const { missing: _missing, ...frame } = snapshot
  stubOverhedgeRuntime({ 'messageBookmarks.list': () => snapshot })
  const runtime = window.api.runtime
  Reflect.set(window.api, 'runtime', {
    ...runtime,
    subscribe: async (
      request: Parameters<typeof runtime.subscribe>[0],
      callback: Parameters<typeof runtime.subscribe>[1]
    ) => {
      if (request.method !== 'messageBookmarks.subscribe') {
        return runtime.subscribe(request, callback)
      }
      callback({ id: 'fixture', ok: true, result: frame, _meta: { runtimeId: 'fixture' } })
      return { unsubscribe: () => {}, sendBinary: () => {} }
    }
  })
}

function Chat({ filler = 0 }: { filler?: number }): React.JSX.Element {
  return (
    <MessageBookmarkScope target={{ kind: 'local' }} sessionId={CHAT}>
      <div className="native-chat-appearance relative flex flex-col" style={{ height: 620 }}>
        <NativeChatPaneHeader
          tabId="fixture-tab"
          worktreeId="fixture-workspace"
          groupId="fixture-group"
          nativeChat={{ sessionId: CHAT, agent: 'claude' }}
          focused
          colorScheme={undefined}
          handOff={{ open: () => {}, disabled: false }}
        />
        <NativeChatMessageList
          session={{
            messages: chatRows(filler),
            agent: 'claude',
            sessionId: CHAT,
            status: 'ready',
            readPhase: 'ready',
            hasMore: false,
            loadingEarlier: false,
            olderHistoryGeneration: 0,
            loadEarlier: async () => 'applied'
          }}
          isWorking={false}
          expandSignal={false}
        />
      </div>
    </MessageBookmarkScope>
  )
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 350))

async function openChatList(frame: HTMLElement): Promise<void> {
  const trigger = await waitForElement<HTMLElement>(frame, '[data-chat-message-bookmarks]')
  await pressTrigger(trigger)
  await settle()
}

async function nameLatest(frame: HTMLElement): Promise<void> {
  await waitForElement(frame, '[data-chat-message-bookmarks]')
  const pressed = frame.querySelectorAll<HTMLElement>(
    '[data-message-bookmark-action][aria-pressed="true"]'
  )
  const last = [...pressed].at(-1)
  if (last) {
    await pressTrigger(last)
  }
  await settle()
}

const chatFixture = (
  width: number,
  interact: (frame: HTMLElement) => Promise<void>
): ReturnType<typeof defineFixture> =>
  defineFixture({ width, setup: () => serve(IN_CHAT), render: () => <Chat />, interact })

/** Marked messages at rest; the latest reply always shows its action row. */
export const chatAtRest = chatFixture(760, settle)
export const chatAtRestNarrow = chatFixture(390, settle)
export const nameBookmark = chatFixture(760, nameLatest)
export const chatList = chatFixture(760, openChatList)
export const chatListNarrow = chatFixture(390, openChatList)

/** A bookmark near the top of a long chat, opened from its end: the row lands in view. */
export const jumpFromChatList = defineFixture({
  width: 760,
  setup: () => serve(IN_CHAT),
  render: () => <Chat filler={60} />,
  interact: async (frame) => {
    await openChatList(frame)
    const row = await waitForElement<HTMLElement>(
      document,
      '[data-message-bookmark-row="u1"] button'
    )
    row.click()
    await settle()
    await settle()
  }
})

/** A frame that contains the sheet, so its width is the fixture's and not the page's. */
function SheetFrame(): React.JSX.Element {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <div
      ref={setContainer}
      className="relative transform-gpu bg-background"
      style={{ height: 620 }}
    >
      <PortalContainerContext value={container}>
        {container ? <MessageBookmarksSheetHost /> : null}
      </PortalContainerContext>
    </div>
  )
}

const sheetFixture = (
  width: number,
  snapshot: MessageBookmarkSnapshot,
  interact: () => Promise<void>
): ReturnType<typeof defineFixture> =>
  defineFixture({
    width,
    setup: () => {
      serve(snapshot)
      openMessageBookmarks()
    },
    render: () => <SheetFrame />,
    interact
  })

export const allBookmarks = sheetFixture(900, EVERYWHERE, settle)
export const allBookmarksNarrow = sheetFixture(390, EVERYWHERE, settle)
export const allBookmarksSearch = sheetFixture(900, EVERYWHERE, async () => {
  const input = await waitForElement<HTMLInputElement>(
    document,
    '[data-message-bookmarks-sheet] input'
  )
  await typeInto(input, 'empty')
  await nextFrames()
  await settle()
})
export const allBookmarksEmpty = sheetFixture(900, { bookmarks: [] }, settle)
