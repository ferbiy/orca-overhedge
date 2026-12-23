// Overhedge: whether a decision card's "Other…" field is being typed in. Leaving the field by
// pressing something else ends it only after that press lands: ending it folds the card, which
// would move the press's target away.
import { useEffect, useRef, useState, type FocusEvent } from 'react'

export function useDecisionTyping(): {
  typing: boolean
  setTyping: (typing: boolean) => void
  onFieldBlur: (event: FocusEvent<HTMLInputElement>) => void
} {
  const [typing, setTyping] = useState(false)
  const pressed = useRef(false)
  const left = useRef(false)
  useEffect(() => {
    if (!typing) {
      return undefined
    }
    let timer: number | undefined
    const onDown = (): void => {
      pressed.current = true
    }
    const onUp = (): void => {
      pressed.current = false
      if (left.current) {
        timer = window.setTimeout(() => setTyping(false), 0)
      }
    }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('mouseup', onUp, true)
    return () => {
      pressed.current = false
      left.current = false
      window.clearTimeout(timer)
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('mouseup', onUp, true)
    }
  }, [typing])
  return {
    typing,
    setTyping,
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
