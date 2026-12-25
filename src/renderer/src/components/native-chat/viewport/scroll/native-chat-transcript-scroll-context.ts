import { createContext, useCallback, useMemo, type RefObject } from 'react'

export type NativeChatToolRunScroll = {
  canAdjustToolRunScroll: () => boolean
  adjustToolRunScroll: (delta: number) => void
  readerLeavesEnd: () => void
  /** Overhedge: the jumps' own scroll, for a decision card, and the end of any jump under way. */
  scrollMessageToTop?: (element: HTMLElement, edge?: 'start', inset?: number) => void
  beginNavigation?: () => void
}

export const NativeChatTranscriptScrollContext = createContext<NativeChatToolRunScroll | null>(null)

export function useNativeChatToolRunScroll(
  scrollRef: RefObject<HTMLDivElement | null>,
  isVisible: boolean,
  {
    isAlignPending,
    markProgrammaticScroll
  }: {
    isAlignPending?: () => boolean
    markProgrammaticScroll: (offset: number) => void
  },
  {
    isFollowingEnd,
    readerLeavesEnd,
    scrollMessageToTop,
    beginNavigation
  }: {
    isFollowingEnd: () => boolean
    readerLeavesEnd: () => void
    scrollMessageToTop?: NativeChatToolRunScroll['scrollMessageToTop']
    beginNavigation?: () => void
  }
): NativeChatToolRunScroll {
  const canAdjustToolRunScroll = useCallback(
    () => isVisible && !isFollowingEnd() && !isAlignPending?.(),
    [isAlignPending, isFollowingEnd, isVisible]
  )
  const adjustToolRunScroll = useCallback(
    (delta: number) => {
      const element = scrollRef.current
      if (element && canAdjustToolRunScroll()) {
        const previous = element.scrollTop
        element.scrollTop += delta
        if (element.scrollTop !== previous) {
          markProgrammaticScroll(element.scrollTop)
        }
      }
    },
    [canAdjustToolRunScroll, markProgrammaticScroll, scrollRef]
  )
  return useMemo(
    () => ({
      canAdjustToolRunScroll,
      adjustToolRunScroll,
      readerLeavesEnd,
      scrollMessageToTop,
      beginNavigation
    }),
    [
      adjustToolRunScroll,
      beginNavigation,
      canAdjustToolRunScroll,
      readerLeavesEnd,
      scrollMessageToTop
    ]
  )
}
