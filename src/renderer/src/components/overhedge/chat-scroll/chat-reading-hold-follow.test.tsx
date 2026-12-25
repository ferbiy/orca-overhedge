// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import type { NativeChatTranscriptScroll } from '../../native-chat/viewport/scroll/native-chat-transcript-scroll-types'
import { useNativeChatTranscriptScroll } from '../../native-chat/viewport/scroll/use-native-chat-transcript-scroll'
import type { ChatReadingHoldRows } from './chat-reading-hold'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const VIEWPORT = 500
const no = (): boolean => false

type View = { sent: { key: string; top: number }; isVisible?: boolean; ready?: boolean }

function mountChat(opened: View, openedHeight = 2000) {
  const node = document.createElement('div')
  let height = openedHeight
  const box = { scrollTop: 0 }
  Object.defineProperties(node, {
    scrollHeight: { get: () => height },
    clientHeight: { get: () => VIEWPORT },
    scrollTop: {
      get: () => box.scrollTop,
      set: (top: number) => {
        box.scrollTop = top
      }
    }
  })
  let newest = ''
  let grew = (): void => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        grew = () => callback([], this)
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
  const scrollToEnd = (): void => {
    box.scrollTop = height - VIEWPORT
  }
  let api: NativeChatTranscriptScroll | null = null
  function Chat({ sent, isVisible = true, ready = true }: View): null {
    const scrollRef = useRef<HTMLDivElement | null>(node)
    const contentRef = useRef<HTMLDivElement | null>(null)
    const newestNow = newest
    const readingHold: ChatReadingHoldRows = {
      ready,
      revision: {},
      newest: () => newestNow,
      sentKey: sent.key,
      sentTop: () => sent.top,
      alignSent: () => void (box.scrollTop = sent.top)
    }
    api = useNativeChatTranscriptScroll({
      scrollRef,
      contentRef,
      itemCount: undefined,
      isWorking: true,
      showsTailRow: false,
      isVisible,
      alignToViewportTop: no,
      isAlignPending: no,
      scrollToEnd,
      restoreScrollOffset: no,
      consumeProgrammaticScroll: no,
      reconcileReaderScroll: no,
      readingHold
    })
    return null
  }
  const view = render(<Chat {...opened} />)
  return {
    box,
    api: () => api!,
    show: (next: View) => view.rerender(<Chat {...next} />),
    grow: (to: number, next: View) => {
      height = to
      newest = `${to}`
      view.rerender(<Chat {...next} />)
      if (next.isVisible !== false) {
        act(() => grew())
      }
    }
  }
}

const first = { key: 'first', top: 1800 }
const second = { key: 'second', top: 2010 }

it('follows a reply only until the message just sent reaches the top', () => {
  const chat = mountChat({ sent: first })
  expect(chat.box.scrollTop).toBe(1500)

  act(() => chat.api().scrollToBottom('send'))
  chat.grow(2060, { sent: second })
  expect(chat.box.scrollTop).toBe(1560)
  chat.grow(2400, { sent: second })
  expect(chat.box.scrollTop).toBe(1900)
  chat.grow(2700, { sent: second })
  expect(chat.box.scrollTop).toBe(2010)
  chat.grow(9000, { sent: second })
  expect(chat.box.scrollTop).toBe(2010)
  expect(chat.api().showJump).toBe(true)

  // Going to the end by hand stays there, and never comes back to the message.
  act(() => chat.api().scrollToBottom())
  expect(chat.box.scrollTop).toBe(8500)
  chat.grow(9400, { sent: second })
  expect(chat.box.scrollTop).toBe(8500)
})

it('opens a chat at the last message sent, once its rows are current', () => {
  const chat = mountChat({ sent: first, ready: false }, 5000)
  expect(chat.box.scrollTop).toBe(4500)
  chat.show({ sent: first })
  expect(chat.box.scrollTop).toBe(1800)
})

it('comes back to the message sent when a reply arrived meanwhile, else stays at the end', () => {
  const chat = mountChat({ sent: first })
  expect(chat.box.scrollTop).toBe(1500)
  act(() => chat.api().scrollToBottom('send'))
  chat.grow(2060, { sent: second })
  chat.show({ sent: second, isVisible: false })
  chat.grow(9000, { sent: second, isVisible: false })
  chat.show({ sent: second })
  expect(chat.box.scrollTop).toBe(2010)

  act(() => chat.api().scrollToBottom())
  chat.show({ sent: second, isVisible: false })
  chat.show({ sent: second })
  expect(chat.box.scrollTop).toBe(8500)

  chat.show({ sent: second, isVisible: false })
  chat.grow(9900, { sent: second, isVisible: false })
  chat.show({ sent: second })
  expect(chat.box.scrollTop).toBe(2010)
})
