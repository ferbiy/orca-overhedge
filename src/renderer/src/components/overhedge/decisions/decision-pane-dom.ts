// Overhedge: finding a decision's card or answer field in the same chat pane, from a card or the
// panel. Walks up from the starting element so a second pane of the same chat is never picked.
const FLASH_MS = 1200

/** Fired on a card to show it. A card in a transcript answers (`preventDefault`) by scrolling with
 *  the transcript's own jump, which ends follow-the-end and holds its target while rows measure and
 *  arrive. The browser's smooth scroll must not be used there: the transcript's next scroll write
 *  cancels it partway. */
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

/** Centers a card in the transcript with its own jump; a card taller than the view shows its top. */
export function scrollTranscriptToCard(
  card: HTMLElement,
  scrollMessageToTop: (element: HTMLElement, edge?: 'start', inset?: number) => void
): void {
  const row = card.closest<HTMLElement>('[data-native-chat-window] > [data-index]') ?? card
  const box = card.getBoundingClientRect()
  const view = card.closest('[data-native-chat-scroll]')?.clientHeight ?? box.height
  const above = Math.max(0, (view - box.height) / 2)
  scrollMessageToTop(row, 'start', box.top - row.getBoundingClientRect().top - above)
}

/** Scrolls a mounted card into view and pulses its border once. */
export function revealDecisionCard(card: HTMLElement): void {
  if (card.dispatchEvent(new Event(DECISION_REVEAL_EVENT, { cancelable: true }))) {
    card.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  card.focus({ preventScroll: true })
  card.removeAttribute('data-flash')
  // Restarts the pulse when the same card is shown twice in a row.
  void card.offsetWidth
  card.setAttribute('data-flash', '')
  window.setTimeout(() => card.removeAttribute('data-flash'), FLASH_MS)
}
