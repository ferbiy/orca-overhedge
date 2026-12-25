import { useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import {
  geometryOf,
  hasMeasurableViewport
} from '../../native-chat/viewport/scroll/native-chat-autoscroll'
import { ChatReadingHold, type ChatReadingHoldRows } from './chat-reading-hold'

/** Call before the transcript's own effects: a chat coming on screen opens before it first scrolls. */
export function useChatReadingHold(
  rows: ChatReadingHoldRows | undefined,
  isVisible: boolean,
  transcriptKey: string | undefined
): ChatReadingHold {
  const [hold] = useState(() => new ChatReadingHold())
  useLayoutEffect(() => {
    if (isVisible) {
      hold.open(transcriptKey)
    }
  }, [hold, isVisible, transcriptKey])
  useLayoutEffect(() => hold.update(rows), [hold, rows])
  return hold
}

/** What replaces a plain scroll to the end when a followed transcript grows. */
export function useChatFollowGrowth(
  hold: ChatReadingHold,
  scrollRef: RefObject<HTMLDivElement | null>,
  isVisibleRef: RefObject<boolean>,
  move: { toEnd: () => void; leaveEnd: () => void; sync: () => void }
): () => void {
  const { toEnd, leaveEnd, sync } = move
  return useCallback(() => {
    const element = scrollRef.current
    if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
      return
    }
    const step = hold.step(geometryOf(element))
    if (step === 'follow') {
      toEnd()
      return
    }
    leaveEnd()
    if (step === 'align') {
      hold.align()
      sync()
    }
  }, [hold, isVisibleRef, leaveEnd, scrollRef, sync, toEnd])
}
