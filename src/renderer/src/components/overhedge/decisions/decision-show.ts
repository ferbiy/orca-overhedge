// Overhedge: "Show where this was asked" from the answers panel. The transcript is virtualized, so
// a card in an older message is usually not in the DOM. A mounted card is scrolled to at once;
// otherwise the message is handed to the transcript's own jump (upstream's link target: the
// navigation pages older history in and lands the message), then the card is awaited, scrolled
// into view and pulsed. A message the transcript cannot find gets upstream's "Couldn't find that
// message." toast; anything else that keeps the card from showing gets ours.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  useBotLinkItemTarget,
  type BotLinkTarget
} from '@/lib/agent-session/open/bot-link-item-target'
import {
  attributeValue,
  decisionCardSelector,
  findNear,
  revealDecisionCard
} from './decision-pane-dom'

/** Long enough for history pages to load and the landing scroll to settle. */
const WAIT_MS = 4000

export type ShowDecisionDeps = {
  now: () => number
  nextFrame: (callback: () => void) => void
  notFound: () => void
}

const browserDeps: ShowDecisionDeps = {
  now: () => performance.now(),
  nextFrame: (callback) => {
    requestAnimationFrame(() => callback())
  },
  notFound: () => {
    toast.info(
      translate('overhedge.decisions.showMissing', "Couldn't find where this was asked.")
    )
  }
}

export type ShowDecisionResult = 'shown' | 'missing'

export function showDecisionInChat(
  {
    from,
    decisionId,
    messageId,
    sessionId
  }: {
    /** An element in the same chat pane (the panel). */
    from: Element | null
    decisionId: string
    messageId: string
    /** The structured session the transcript shows; null where it is unknown. */
    sessionId: string | null
  },
  deps: ShowDecisionDeps = browserDeps
): Promise<ShowDecisionResult> {
  const mounted = findNear(from, decisionCardSelector(decisionId))
  if (mounted) {
    revealDecisionCard(mounted)
    return Promise.resolve('shown')
  }
  if (!sessionId) {
    deps.notFound()
    return Promise.resolve('missing')
  }
  const target: BotLinkTarget = { sessionId, itemId: messageId }
  useBotLinkItemTarget.setState({ target })
  const started = deps.now()
  return new Promise((resolve) => {
    const attempt = (): void => {
      const card = findNear(from, decisionCardSelector(decisionId))
      if (card) {
        revealDecisionCard(card)
        resolve('shown')
        return
      }
      const pending = useBotLinkItemTarget.getState().target === target
      if (deps.now() - started < WAIT_MS) {
        deps.nextFrame(attempt)
        return
      }
      if (pending) {
        // The transcript never took the jump (not visible, not ready): withdraw it.
        useBotLinkItemTarget.setState({ target: null })
        deps.notFound()
      } else if (findNear(from, `[data-native-chat-row-key="${attributeValue(messageId)}"]`)) {
        // The message landed but its card did not draw (a collapsed or reflowed row).
        deps.notFound()
      }
      // Otherwise the transcript reported the message missing with its own toast.
      resolve('missing')
    }
    deps.nextFrame(attempt)
  })
}
