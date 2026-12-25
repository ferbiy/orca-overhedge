// Overhedge: walks up from the starting element, so a second pane of the same chat is never picked.
const FLASH_MS = 1200

/** A card in a transcript answers with `preventDefault` and the transcript's own jump: the
 *  transcript's next scroll write would cancel a smooth browser scroll partway. */
export const DECISION_REVEAL_EVENT = 'overhedge-decision-reveal'

/** Fired on a transcript's scroller when the reader or another jump takes over the view. */
export const TRANSCRIPT_NAVIGATION_EVENT = 'overhedge-transcript-navigation'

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
export function revealDecisionCard(card: HTMLElement, takeFocus = true): void {
  if (card.dispatchEvent(new Event(DECISION_REVEAL_EVENT, { cancelable: true }))) {
    card.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  if (takeFocus) {
    card.focus({ preventScroll: true })
  }
  card.removeAttribute('data-flash')
  // Restarts the pulse when the same card is shown twice in a row.
  void card.offsetWidth
  card.setAttribute('data-flash', '')
  window.setTimeout(() => card.removeAttribute('data-flash'), FLASH_MS)
}
