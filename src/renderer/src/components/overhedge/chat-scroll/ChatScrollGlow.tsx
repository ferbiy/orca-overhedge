// Overhedge: slow colour behind a chat's message box while there is more below.
import './chat-scroll-glow.css'
import { useLayoutEffect, useRef } from 'react'

/** Reaches from the transcript's end down to the pane's, behind the dock. */
function useReachPaneEnd(ref: React.RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const glow = ref.current
    const transcript = glow?.parentElement
    const pane = glow?.closest('[data-native-chat-root]')
    if (!glow || !transcript || !pane) {
      return
    }
    // The transcript resizes whenever the dock or the pane does.
    const observer = new ResizeObserver(() => {
      const below = pane.getBoundingClientRect().bottom - transcript.getBoundingClientRect().bottom
      glow.style.setProperty('--below', `${Math.max(0, below)}px`)
    })
    observer.observe(transcript)
    return () => observer.disconnect()
  }, [ref])
}

export function ChatScrollGlow({ visible }: { visible: boolean }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useReachPaneEnd(ref)
  return (
    <div ref={ref} aria-hidden data-shown={visible} data-overhedge-scroll-glow="">
      <span />
      <span />
      <span />
    </div>
  )
}
