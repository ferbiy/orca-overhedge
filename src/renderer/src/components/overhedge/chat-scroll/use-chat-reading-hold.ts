import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import {
  geometryOf,
  hasMeasurableViewport
} from '../../native-chat/viewport/scroll/native-chat-autoscroll'
import { ChatReadingHold, type ChatReadingHoldRows } from './chat-reading-hold'

/** Call before the transcript's own effects: rows a chat opens with settle at the end first. */
export function useChatReadingHold(
  rows: ChatReadingHoldRows | undefined,
  transcriptKey: string | undefined
): ChatReadingHold {
  const [hold] = useState(() => new ChatReadingHold())
  const ready = rows?.ready === true
  useLayoutEffect(() => hold.open(), [hold, ready, transcriptKey])
  useLayoutEffect(() => hold.update(rows), [hold, rows])
  useEffect(() => hold.settle(), [hold, ready, transcriptKey])
  return hold
}

/** What replaces a plain scroll to the end when a followed transcript grows. */
export function useChatFollowGrowth(
  hold: ChatReadingHold,
  scrollRef: RefObject<HTMLDivElement | null>,
  isVisibleRef: RefObject<boolean>,
  move: { toEnd: () => void; leaveEnd: () => void; sync: () => void }
): (revealed?: boolean) => void {
  const { toEnd, leaveEnd, sync } = move
  return useCallback(
    (revealed = false) => {
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return
      }
      const step = hold.step(geometryOf(element), revealed)
      if (step === 'follow') {
        toEnd()
        return
      }
      leaveEnd()
      if (step === 'align') {
        hold.align()
        sync()
      }
    },
    [hold, isVisibleRef, leaveEnd, scrollRef, sync, toEnd]
  )
}
