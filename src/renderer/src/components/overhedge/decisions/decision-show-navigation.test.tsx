// @vitest-environment happy-dom
// A decision jump against the transcript's real navigation: one that was replaced, called off or
// timed out must never move the view or the keyboard later.
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useMemo, useRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  targetBotLinkItem,
  useBotLinkItemTarget
} from '@/lib/agent-session/open/bot-link-item-target'
import type { NativeChatMessageSlot } from '../../native-chat/conversation/slots/native-chat-transcript-slots'
import type { NativeChatOlderPageResult } from '@/runtime/native-chat/session-read/native-chat-pagination'
import {
  useNativeChatNavigation,
  useNativeChatNavigationRequest
} from '../../native-chat/viewport/navigation/use-native-chat-transcript-navigation'
import { NativeChatTranscriptScrollContext } from '../../native-chat/viewport/scroll/native-chat-transcript-scroll-context'
import { useNativeChatReaderScrollInput } from '../../native-chat/viewport/scroll/native-chat-reader-scroll-input'
import { agentMessage } from './decisions-fixture-parts.test-fixture'
import { showDecisionInChat, type ShowDecisionDeps, type ShowDecisionResult } from './decision-show'
import { OverhedgeDecisionCard } from './OverhedgeDecisionCard'

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ unifiedTabsByWorktree: {} }) } }))

const slot = (id: string): NativeChatMessageSlot => ({
  kind: 'message',
  message: agentMessage({ id, content: '' }),
  updates: undefined,
  turnKey: undefined,
  activeTurnIsWorking: false,
  trailingRun: false,
  receipt: undefined,
  status: undefined,
  folded: false,
  drawsMessage: true,
  turnFolds: false,
  turnDiff: undefined,
  estimatedHeight: 24
})
const RECENT = [slot('recent')]
const ALL = [slot('old'), slot('recent')]
const noop = (): void => {}

let clock = 0
let frames: (() => void)[] = []
let notFound = vi.fn<() => void>()
const deps: ShowDecisionDeps = {
  now: () => clock,
  nextFrame: (callback) => {
    frames.push(callback)
  },
  notFound: () => notFound()
}

/** Enough frames for the page to commit, the message to land and its card to draw. */
async function runFrames(): Promise<void> {
  for (let frame = 0; frame < 5; frame += 1) {
    await act(async () => {
      for (const callback of frames.splice(0)) {
        callback()
      }
    })
  }
}

function mountChat() {
  const page = Promise.withResolvers<NativeChatOlderPageResult>()
  const scrolled: (string | undefined)[] = []
  const scrollMessageToTop = (element: HTMLElement): void => {
    scrolled.push(element.dataset.row)
  }
  function Chat({ loaded, cards }: { loaded: boolean; cards: boolean }): React.JSX.Element {
    const scrollRef = useRef<HTMLDivElement>(null)
    const slots = loaded ? ALL : RECENT
    const request = useNativeChatNavigationRequest(slots, 'chat', true)
    const navigation = useNativeChatNavigation({
      request,
      rail: { items: [], onActivate: noop },
      slots,
      waitingSlots: [],
      conversation: [],
      subagentRows: new Map(),
      roster: undefined,
      journalItems: undefined,
      subagentId: null,
      transcriptKey: 'chat',
      session: { sessionId: 'chat', readPhase: 'ready' },
      catchUp: null,
      isVisible: true,
      loadEarlier: () => page.promise,
      holdHistory: noop,
      releaseHistory: noop,
      scrollRef,
      scrollMessageToTop,
      readerLeavesEnd: noop,
      readerAtEnd: () => true,
      scrollToBottom: noop
    })
    const reader = useNativeChatReaderScrollInput(scrollRef, {
      onReaderScroll: navigation.beginNavigation,
      onLeaveEnd: noop,
      onScrollGesture: noop
    })
    const { beginNavigation } = navigation
    const scroll = useMemo(
      () => ({
        canAdjustToolRunScroll: () => true,
        adjustToolRunScroll: noop,
        readerLeavesEnd: noop,
        scrollMessageToTop,
        beginNavigation
      }),
      [beginNavigation]
    )
    return (
      <TooltipProvider>
        <NativeChatTranscriptScrollContext.Provider value={scroll}>
          <div ref={scrollRef} data-native-chat-scroll="" {...reader.scrollerProps}>
            <div data-native-chat-window="">
              {slots.map(({ message: { id } }, index) => (
                <div key={id} data-index={index} data-row={id}>
                  {id === 'recent' || cards ? (
                    <OverhedgeDecisionCard
                      decisionId={`${id}#0`}
                      number={1}
                      question="Ship it?"
                      questionText="Ship it?"
                      options={['Yes']}
                      draftScopeKey="navigation-test"
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </NativeChatTranscriptScrollContext.Provider>
        <button type="button">Arrow</button>
        <textarea />
      </TooltipProvider>
    )
  }
  const view = render(<Chat loaded={false} cards={false} />)
  const arrow = view.getByRole('button', { name: 'Arrow' })
  return {
    view,
    scrolled,
    composer: view.getByRole('textbox'),
    transcript: view.getByRole('region'),
    card: (id: string) =>
      view.container.querySelector<HTMLElement>(`[data-overhedge-decision="${id}#0"]`),
    press: async (id: string): Promise<{ result: Promise<ShowDecisionResult> }> => {
      arrow.focus()
      let result: Promise<ShowDecisionResult> | undefined
      await act(async () => {
        result = showDecisionInChat(
          { from: arrow, decisionId: `${id}#0`, messageId: id, sessionId: 'chat' },
          deps
        )
      })
      return { result: result! }
    },
    loadHistory: async (cards = true) => {
      await act(async () => {
        view.rerender(<Chat loaded cards={cards} />)
        page.resolve('applied')
      })
      await runFrames()
    },
    drawCards: async () => {
      view.rerender(<Chat loaded cards />)
      await runFrames()
    }
  }
}

beforeEach(() => {
  clock = 0
  frames = []
  notFound = vi.fn<() => void>()
  useBotLinkItemTarget.setState({ target: null, prompt: null })
})
afterEach(cleanup)

it('drops the jump still reading history when the arrow of a drawn card is pressed', async () => {
  const chat = mountChat()
  const old = await chat.press('old')
  await chat.press('recent')
  expect(chat.scrolled).toEqual(['recent'])
  await chat.loadHistory()
  expect(await old.result).toBe('missing')
  expect(chat.scrolled).toEqual(['recent'])
})

it("drops another feature's jump too", async () => {
  const chat = mountChat()
  await act(async () => targetBotLinkItem('chat', 'old'))
  await chat.press('recent')
  await chat.loadHistory()
  expect(chat.scrolled).toEqual(['recent'])
})

it.each(['before', 'after'])(
  'stays away once the reader scrolls %s the message lands',
  async (when) => {
    const chat = mountChat()
    const { result } = await chat.press('old')
    if (when === 'after') {
      await chat.loadHistory(false)
    }
    fireEvent.wheel(chat.transcript, { deltaY: 30 })
    const before = [...chat.scrolled]
    chat.composer.focus()
    await (when === 'after' ? chat.drawCards() : chat.loadHistory())
    expect(await result).toBe('missing')
    expect(chat.card('old')).not.toBeNull()
    expect(chat.scrolled).toEqual(before)
    expect(document.activeElement).toBe(chat.composer)
  }
)

it('starts over when pressed again after the reader called the jump off', async () => {
  const chat = mountChat()
  await chat.press('old')
  fireEvent.wheel(chat.transcript, { deltaY: 30 })
  const again = await chat.press('old')
  await chat.loadHistory()
  expect(await again.result).toBe('shown')
})

it('shows a slow card without taking the keyboard from the composer', async () => {
  const chat = mountChat()
  const { result } = await chat.press('old')
  chat.composer.focus()
  await chat.loadHistory()
  expect(await result).toBe('shown')
  expect(chat.scrolled.at(-1)).toBe('old')
  expect(document.activeElement).toBe(chat.composer)
})

it('focuses the card when the focus is still where the press left it', async () => {
  const chat = mountChat()
  await chat.press('old')
  await chat.loadHistory()
  expect(document.activeElement).toBe(chat.card('old'))
})

it('yields to another link opened while it waits for its card', async () => {
  const chat = mountChat()
  const { result } = await chat.press('old')
  await act(async () => targetBotLinkItem('chat', 'recent'))
  await chat.loadHistory()
  expect(await result).toBe('missing')
  expect(chat.scrolled).toEqual(['recent'])
})

it('ends the jump in the transcript when it gives up', async () => {
  const chat = mountChat()
  const { result } = await chat.press('old')
  clock = 61_000
  await runFrames()
  expect(await result).toBe('missing')
  expect(notFound).toHaveBeenCalledOnce()
  await chat.loadHistory()
  expect(chat.scrolled).toEqual([])
})
