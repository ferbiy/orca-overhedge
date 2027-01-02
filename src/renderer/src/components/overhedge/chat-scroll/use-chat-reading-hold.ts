import { useCallback, useContext, useLayoutEffect, useState, type RefObject } from 'react'
import {
  geometryOf,
  hasMeasurableViewport,
  type ScrollGeometry
} from '../../native-chat/viewport/scroll/native-chat-autoscroll'
import { hasNativeChatReadingPosition } from '../../native-chat/viewport/navigation/use-native-chat-reading-position'
import { NativeChatViewTabContext } from '../../native-chat/pane/ownership/native-chat-view-memory'
import { ChatReadingHold, type ChatReadingHoldRows } from './chat-reading-hold'

/** Call before the transcript's own effects: a chat coming on screen opens before it first scrolls. */
export function useChatReadingHold(
  rows: ChatReadingHoldRows | undefined,
  isVisible: boolean,
  transcriptKey: string | undefined
): ChatReadingHold {
  const [hold] = useState(() => new ChatReadingHold())
  const tab = useContext(NativeChatViewTabContext)
  useLayoutEffect(() => {
    if (isVisible) {
      const returning =
        tab !== null &&
        transcriptKey !== undefined &&
        hasNativeChatReadingPosition(tab, transcriptKey)
      hold.open(transcriptKey, returning)
    }
  }, [hold, isVisible, tab, transcriptKey])
  useLayoutEffect(() => hold.update(rows), [hold, rows])
  return hold
}

/** What replaces a plain scroll to the end when a followed transcript grows, or one frame of it at
 *  `offset`. False once the view no longer follows. */
export function useChatFollowGrowth(
  hold: ChatReadingHold,
  scrollRef: RefObject<HTMLDivElement | null>,
  isVisibleRef: RefObject<boolean>,
  move: { toEnd: (offset?: number) => boolean; leaveEnd: () => void; sync: () => void }
): (offset?: number) => boolean {
  const { toEnd, leaveEnd, sync } = move
  return useCallback(
    (offset?: number) => {
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return false
      }
      const step = hold.step(geometryOf(element))
      if (step === 'follow') {
        return toEnd(offset)
      }
      leaveEnd()
      if (step === 'align') {
        hold.align()
        sync()
      }
      return false
    },
    [hold, isVisibleRef, leaveEnd, scrollRef, sync, toEnd]
  )
}

/** Run as a chat hides: left at its end, it comes back to that place, not to a later end. */
export function useChatKeptPlace(
  hold: ChatReadingHold,
  followingRef: RefObject<boolean>,
  geometryRef: RefObject<ScrollGeometry | null>,
  detachedScrollTopRef: RefObject<number | null>
): () => void {
  return useCallback(() => {
    if (hold.isOn() && followingRef.current && geometryRef.current) {
      followingRef.current = false
      detachedScrollTopRef.current = geometryRef.current.scrollTop
    }
  }, [detachedScrollTopRef, followingRef, geometryRef, hold])
}
