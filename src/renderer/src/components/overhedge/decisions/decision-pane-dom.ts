// Overhedge: finding a decision's card or answer field in the same chat pane, from a card or the
// panel. Walks up from the starting element so a second pane of the same chat is never picked.
const FLASH_MS = 1200

function attributeValue(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replaceAll(/["\\]/g, '\\$&')
}

function findNear(from: Element | null, selector: string): HTMLElement | null {
  for (let scope = from?.parentElement ?? null; scope; scope = scope.parentElement) {
    const found = scope.querySelector<HTMLElement>(selector)
    if (found) {
      return found
    }
  }
  return null
}

/** Scrolls the decision's card into view and flashes it. */
export function showDecisionCard(from: Element | null, decisionId: string): void {
  const card = findNear(from, `[data-overhedge-decision="${attributeValue(decisionId)}"]`)
  if (!card) {
    return
  }
  card.scrollIntoView({ block: 'center', behavior: 'smooth' })
  card.focus({ preventScroll: true })
  card.setAttribute('data-flash', '')
  window.setTimeout(() => card.removeAttribute('data-flash'), FLASH_MS)
}

/** Focuses the decision's answer field in the panel once it has drawn. */
export function focusDecisionAnswer(from: Element | null, decisionId: string): void {
  requestAnimationFrame(() => {
    const input = findNear(
      from,
      `[data-overhedge-answer-input="${attributeValue(decisionId)}"]`
    )
    if (input instanceof HTMLInputElement) {
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    }
  })
}
