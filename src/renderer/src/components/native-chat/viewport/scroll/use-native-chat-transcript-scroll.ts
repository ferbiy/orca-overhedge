import { useNativeChatViewDisconnect } from '../../pane/ownership/use-native-chat-view-disconnect'
import { useNativeChatReaderReturn } from './use-native-chat-reader-return'
import { useNativeChatTranscriptResize } from './use-native-chat-transcript-resize'
import { useNativeChatForwardedScroll } from './use-native-chat-forwarded-scroll'

import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { UIEventHandler } from 'react'
import {
  distanceFromBottom,
  geometryOf,
  hasMeasurableViewport,
  isNearBottom,
  NATIVE_CHAT_FOLLOW_REARM_PX,
  nextFollowingEnd,
  shouldShowJumpToLatest,
  type ScrollGeometry
} from './native-chat-autoscroll'
import type {
  NativeChatTranscriptScroll,
  NativeChatTranscriptScrollOptions
} from './native-chat-transcript-scroll-types'
import type { NativeChatAlignEdge } from '../virtualization/use-native-chat-viewport-align'
import { holdNativeChatFreeSpace } from './native-chat-held-free-space'
import {
  useChatFollowGrowth,
  useChatKeptPlace,
  useChatReadingHold
} from '../../../overhedge/chat-scroll/use-chat-reading-hold'
import { nextKeyedTranscriptState } from '../keyed-transcript-state'

export function useNativeChatTranscriptScroll({
  scrollRef,
  contentRef,
  itemCount,
  landing,
  isWorking,
  showsTailRow,
  isVisible,
  turnToggleRevision,
  alignToViewportTop,
  isAlignPending,
  scrollToEnd,
  restoreScrollOffset,
  consumeProgrammaticScroll,
  takePendingApplicationGeometry,
  reconcileReaderScroll,
  onLeaveEnd,
  onReturnToEnd,
  onToggleResumesFollowing,
  transcriptKey,
  readingHold
}: NativeChatTranscriptScrollOptions): NativeChatTranscriptScroll {
  const [showJumpState, setShowJumpState] = useState({ key: transcriptKey, value: false })
  const showJump = showJumpState.key === transcriptKey ? showJumpState.value : false
  const setShowJump = useCallback(
    (shown: boolean) =>
      setShowJumpState((previous) => nextKeyedTranscriptState(previous, transcriptKey, shown)),
    [transcriptKey]
  )
  const followingRef = useRef(true)
  const hold = useChatReadingHold(readingHold, isVisible, transcriptKey)
  const previousGeometryRef = useRef<ScrollGeometry | null>(null)
  const readerReturn = useNativeChatReaderReturn(
    scrollRef,
    followingRef,
    previousGeometryRef,
    takePendingApplicationGeometry
  )
  const { performApplicationScroll, observeVisibility, readerAtEnd } = readerReturn
  const detachedScrollTopRef = useRef<number | null>(null)
  const isVisibleRef = useRef(isVisible)
  const previousIsVisibleRef = useRef(isVisible)
  const previousDistanceFromEndRef = useRef(Number.POSITIVE_INFINITY)

  const syncScrollState = useCallback(
    (knownGeometry?: ScrollGeometry): ScrollGeometry | null => {
      holdNativeChatFreeSpace(scrollRef.current, contentRef.current, followingRef.current)
      if (followingRef.current) {
        detachedScrollTopRef.current = null
        setShowJump(false)
        return knownGeometry ?? null
      }
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return null
      }
      const geometry = knownGeometry ?? geometryOf(element)
      detachedScrollTopRef.current = geometry.scrollTop
      setShowJump(shouldShowJumpToLatest(false, geometry))
      return geometry
    },
    [contentRef, scrollRef, setShowJump]
  )

  const holdPlace = useCallback(() => {
    followingRef.current = false
    hold.settle()
    const element = scrollRef.current
    if (element) {
      previousDistanceFromEndRef.current = distanceFromBottom(geometryOf(element))
    }
    // Replace a pending virtualizer target before the browser applies the gesture.
    reconcileReaderScroll(true)
    syncScrollState()
  }, [hold, reconcileReaderScroll, scrollRef, syncScrollState])
  const leaveEnd = useCallback(() => {
    onLeaveEnd?.()
    holdPlace()
  }, [onLeaveEnd, holdPlace])

  const { clearForwardedScroll, observeForwardedMovement, forwardedGesture, deferPinIfForwarding } =
    useNativeChatForwardedScroll({
      scrollRef,
      isVisibleRef,
      followingRef,
      previousGeometryRef,
      isAlignPending,
      performApplicationScroll,
      scrollToEnd,
      reconcileReaderScroll,
      readerLeavesEnd: leaveEnd
    })

  const readerLeavesEnd = useCallback(() => {
    clearForwardedScroll()
    leaveEnd()
  }, [clearForwardedScroll, leaveEnd])

  const followTo = useCallback(
    (offset?: number) => {
      holdNativeChatFreeSpace(scrollRef.current, contentRef.current, true)
      if (
        !isVisibleRef.current ||
        !hasMeasurableViewport(scrollRef.current) ||
        deferPinIfForwarding()
      ) {
        return false
      }
      clearForwardedScroll()
      performApplicationScroll(
        offset === undefined ? scrollToEnd : () => restoreScrollOffset(offset)
      )
      return true
    },
    [
      contentRef,
      clearForwardedScroll,
      deferPinIfForwarding,
      performApplicationScroll,
      restoreScrollOffset,
      scrollRef,
      scrollToEnd
    ]
  )

  const followGrowth = useChatFollowGrowth(hold, scrollRef, isVisibleRef, {
    toEnd: followTo,
    leaveEnd: readerLeavesEnd,
    sync: syncScrollState
  })

  const onScroll = useCallback<UIEventHandler<HTMLDivElement>>(
    (event) => {
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return
      }
      const geometry = geometryOf(element)
      const pendingApplicationGeometry = takePendingApplicationGeometry?.() ?? null
      if (pendingApplicationGeometry) {
        previousGeometryRef.current = pendingApplicationGeometry
      }
      const previous = previousGeometryRef.current
      const programmatic = consumeProgrammaticScroll(event.nativeEvent, previous)
      observeForwardedMovement(geometry, programmatic)
      const wasFollowing = followingRef.current
      const settling = isAlignPending()
      followingRef.current = nextFollowingEnd({
        following: wasFollowing,
        programmatic,
        geometry,
        previous,
        previousDistanceFromEnd: previousDistanceFromEndRef.current,
        // Overhedge: a chat that holds still never rearms by scrolling; restoring a place can graze the end.
        settling: settling || (readingHold !== undefined && !wasFollowing)
      })
      if (wasFollowing && !followingRef.current) {
        clearForwardedScroll()
        hold.settle()
        onLeaveEnd?.()
      }
      reconcileReaderScroll(false)
      previousDistanceFromEndRef.current = distanceFromBottom(geometry)
      syncScrollState(geometry)
      if (readerReturn.readerReturned(geometry, programmatic)) {
        onReturnToEnd?.()
      }
      if (
        followingRef.current &&
        previous !== null &&
        !programmatic &&
        !settling &&
        !isNearBottom(geometry, NATIVE_CHAT_FOLLOW_REARM_PX)
      ) {
        followGrowth()
      }
    },
    [
      clearForwardedScroll,
      consumeProgrammaticScroll,
      followGrowth,
      hold,
      isAlignPending,
      observeForwardedMovement,
      onLeaveEnd,
      onReturnToEnd,
      readerReturn,
      readingHold,
      reconcileReaderScroll,
      scrollRef,
      syncScrollState,
      takePendingApplicationGeometry
    ]
  )

  const scrollToBottom = useCallback(
    (reason?: 'send') => {
      if (!isVisibleRef.current) {
        return
      }
      clearForwardedScroll()
      followingRef.current = true
      hold.atEnd(reason)
      followTo()
      setShowJump(false)
      onReturnToEnd?.(reason)
    },
    [clearForwardedScroll, hold, onReturnToEnd, followTo, setShowJump]
  )

  const repinIfFollowing = useCallback(() => {
    if (followingRef.current) {
      followGrowth()
    }
  }, [followGrowth])

  const scrollMessageToTop = useCallback(
    (element: HTMLElement, edge?: NativeChatAlignEdge, inset?: number) => {
      clearForwardedScroll()
      followingRef.current = false
      onLeaveEnd?.()
      alignToViewportTop(element, edge, inset)
    },
    [alignToViewportTop, clearForwardedScroll, onLeaveEnd]
  )

  const keepPlace = useChatKeptPlace(hold, followingRef, previousGeometryRef, detachedScrollTopRef)
  useNativeChatViewDisconnect(() => {
    keepPlace()
    previousIsVisibleRef.current = isVisibleRef.current = false
    observeVisibility(false, false)
    takePendingApplicationGeometry?.()
  })

  const committedTranscriptKeyRef = useRef(transcriptKey)
  useLayoutEffect(() => {
    const swapped = committedTranscriptKeyRef.current !== transcriptKey
    committedTranscriptKeyRef.current = transcriptKey
    if (swapped) {
      followingRef.current = true
      detachedScrollTopRef.current = null
      previousGeometryRef.current = null
      previousDistanceFromEndRef.current = Number.POSITIVE_INFINITY
      takePendingApplicationGeometry?.()
    }
    if (isVisible !== previousIsVisibleRef.current || swapped) {
      clearForwardedScroll()
      if (!isVisible) {
        keepPlace()
        takePendingApplicationGeometry?.()
      }
    }
    const revealed = (isVisible && !previousIsVisibleRef.current) || (isVisible && swapped)
    isVisibleRef.current = isVisible
    previousIsVisibleRef.current = isVisible
    observeVisibility(isVisible, revealed)
    if (!isVisible) {
      return
    }
    if (!followingRef.current) {
      if (revealed) {
        if (detachedScrollTopRef.current !== null) {
          const offset = detachedScrollTopRef.current
          performApplicationScroll(() => restoreScrollOffset(offset))
        }
        followingRef.current = readerAtEnd(NATIVE_CHAT_FOLLOW_REARM_PX)
      }
      syncScrollState()
      return
    }
    followGrowth()
  }, [
    clearForwardedScroll,
    followGrowth,
    isVisible,
    itemCount,
    landing,
    keepPlace,
    isWorking,
    // Overhedge: a chat lands once its rows are current.
    readingHold?.ready,
    performApplicationScroll,
    readerAtEnd,
    observeVisibility,
    restoreScrollOffset,
    showsTailRow,
    syncScrollState,
    takePendingApplicationGeometry,
    transcriptKey
  ])

  // Toggling a turn can leave the reader at the end without a scroll event to resume following.
  const resumeFollowing = (): void => {
    followingRef.current = true
    onToggleResumesFollowing?.()
  }
  const onToggleReachesEnd = useEffectEvent(resumeFollowing)
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (
      !followingRef.current &&
      hasMeasurableViewport(element) &&
      isNearBottom(geometryOf(element), NATIVE_CHAT_FOLLOW_REARM_PX)
    ) {
      onToggleReachesEnd()
    }
  }, [turnToggleRevision, scrollRef])

  useNativeChatTranscriptResize({
    scrollRef,
    contentRef,
    isVisibleRef,
    observeResize: readerReturn.observeResize,
    landing,
    animateGrowth: isWorking && itemCount === undefined,
    followingRef,
    followTo: followGrowth,
    syncScrollState,
    onShrinkToEnd: () => {
      // Overhedge: a chat that holds still is not put back to following by a row that closes.
      if (!isAlignPending() && readingHold === undefined) {
        resumeFollowing()
      }
    }
  })

  return {
    showJump,
    recordReaderScroll: readerReturn.recordReaderScroll,
    onScroll,
    scrollToBottom,
    readerAtEnd: readerReturn.readerAtEnd,
    repinIfFollowing,
    scrollMessageToTop,
    readerLeavesEnd,
    holdPlace: () => {
      holdPlace()
      return () => {
        followingRef.current = readerAtEnd(NATIVE_CHAT_FOLLOW_REARM_PX)
        syncScrollState()
      }
    },
    isFollowingEnd: readerReturn.isFollowingEnd,
    forwardedGesture
  }
}
