import { useCallback, type RefObject } from 'react'
import { TRANSCRIPT_NAVIGATION_EVENT } from './decision-pane-dom'

/** A decision jump waiting for its card yields to any other jump in its transcript. */
export function useAnnouncedNavigation(
  cancelNavigation: () => void,
  scrollRef: RefObject<HTMLElement | null>
): () => void {
  return useCallback(() => {
    cancelNavigation()
    scrollRef.current?.dispatchEvent(new Event(TRANSCRIPT_NAVIGATION_EVENT, { bubbles: true }))
  }, [cancelNavigation, scrollRef])
}
