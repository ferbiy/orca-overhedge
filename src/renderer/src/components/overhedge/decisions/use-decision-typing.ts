// Overhedge: typing in "Other…" ends only after an outside press lands; the fold would move its target.
import { useEffect, useRef, useState, type FocusEvent } from 'react'

export function useDecisionTyping(): {
  typing: boolean
  setTyping: (typing: boolean) => void
  onFieldBlur: (event: FocusEvent<HTMLInputElement>) => void
  onFieldFocus: () => void
} {
  const [typing, setTyping] = useState(false)
  const pressed = useRef(false)
  const left = useRef(false)
  useEffect(() => {
    if (!typing) {
      return undefined
    }
    const onDown = (): void => {
      pressed.current = true
    }
    const onUp = (): void => {
      pressed.current = false
    }
    // On the window, so whatever was pressed has handled its click first.
    const onClick = (): void => {
      if (left.current) {
        setTyping(false)
      }
    }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('mouseup', onUp, true)
    window.addEventListener('click', onClick)
    return () => {
      pressed.current = false
      left.current = false
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('mouseup', onUp, true)
      window.removeEventListener('click', onClick)
    }
  }, [typing])
  return {
    typing,
    setTyping,
    // Back in the field after a press that never clicked (a right-click): typing goes on.
    onFieldFocus: () => {
      left.current = false
    },
    onFieldBlur: (event) => {
      // The window lost focus, not the field: typing goes on when it returns.
      if (document.activeElement === event.currentTarget) {
        return
      }
      if (pressed.current) {
        left.current = true
      } else {
        setTyping(false)
      }
    }
  }
}
