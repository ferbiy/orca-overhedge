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

function mountChat() {
  const node = document.createElement('div')
  let height = 2000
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
  function Chat({ sent }: { sent: { key: string; top: number } }): null {
    const scrollRef = useRef<HTMLDivElement | null>(node)
    const contentRef = useRef<HTMLDivElement | null>(null)
    const readingHold: ChatReadingHoldRows = {
      ready: true,
      revision: {},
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
      isVisible: true,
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
  const first = { key: 'first', top: 100 }
  const view = render(<Chat sent={first} />)
  return {
    box,
    api: () => api!,
    grow: (to: number, sent = first) => {
      view.rerender(<Chat sent={sent} />)
      height = to
      act(() => grew())
    }
  }
}

it('follows a reply only until the message just sent reaches the top', () => {
  const chat = mountChat()
  expect(chat.box.scrollTop).toBe(1500)

  act(() => chat.api().scrollToBottom('send'))
  const second = { key: 'second', top: 2010 }
  chat.grow(2060, second)
  expect(chat.box.scrollTop).toBe(1560)
  chat.grow(2400, second)
  expect(chat.box.scrollTop).toBe(1900)
  chat.grow(2700, second)
  expect(chat.box.scrollTop).toBe(2010)
  chat.grow(9000, second)
  expect(chat.box.scrollTop).toBe(2010)
  expect(chat.api().showJump).toBe(true)

  // Going to the end by hand stays there, and never comes back to the message.
  act(() => chat.api().scrollToBottom())
  expect(chat.box.scrollTop).toBe(8500)
  chat.grow(9400, second)
  expect(chat.box.scrollTop).toBe(8500)
})
