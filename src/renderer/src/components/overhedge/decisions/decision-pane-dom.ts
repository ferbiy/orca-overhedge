// Overhedge: finding a decision's card or answer field in the same chat pane, from a card or the
// panel. Walks up from the starting element so a second pane of the same chat is never picked.
const FLASH_MS = 1200

/** Fired on a card just before it is scrolled to. The card answers by ending the transcript's
 *  follow-the-end mode: a programmatic scroll never does, so while a turn runs the next growth
 *  would pin the view back to the bottom and the arrow would seem to do nothing. */
export const DECISION_REVEAL_EVENT = 'overhedge-decision-reveal'

export function attributeValue(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replaceAll(/["\\]/g, '\\$&')
}

export function findNear(from: Element | null, selector: string): HTMLElement | null {
  for (let scope = from?.parentElement ?? null; scope; scope = scope.parentElement) {
    const found = scope.querySelector<HTMLElement>(selector)
    if (found) {
      return found
    }
  }
  return null
}

export function decisionCardSelector(decisionId: string): string {
  return `[data-overhedge-decision="${attributeValue(decisionId)}"]`
}

/** Scrolls a mounted card into view and pulses its border once. */
export function revealDecisionCard(card: HTMLElement): void {
  card.dispatchEvent(new Event(DECISION_REVEAL_EVENT))
  card.scrollIntoView({ block: 'center', behavior: 'smooth' })
  card.focus({ preventScroll: true })
  card.removeAttribute('data-flash')
  // Restarts the pulse when the same card is shown twice in a row.
  void card.offsetWidth
  card.setAttribute('data-flash', '')
  window.setTimeout(() => card.removeAttribute('data-flash'), FLASH_MS)
}

/** Focuses the decision's answer field in the panel once it has drawn. */
export function focusDecisionAnswer(from: Element | null, decisionId: string): void {
  requestAnimationFrame(() => {
    const input = findNear(from, `[data-overhedge-answer-input="${attributeValue(decisionId)}"]`)
    if (input instanceof HTMLInputElement) {
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    }
  })
}
