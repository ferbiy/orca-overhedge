// Overhedge: "Show where this was asked" from the answers panel. The transcript is virtualized, so
// a card in an older message is usually not in the DOM. A mounted card is scrolled to at once;
// otherwise the message is handed to the transcript's own jump (upstream's link target: the
// navigation pages older history in and lands the message, however long that takes), then the card
// is awaited, scrolled into view and pulsed. A message the transcript cannot find gets upstream's "Couldn't find that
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

/** From the message landing to its card drawing. */
const DRAW_MS = 4000
/** A jump still pending by then was never taken up: the transcript settles every one it starts. */
const JUMP_MS = 60_000

/** The jump under way. Pressing the arrow again joins it; a new one would start paging over. */
let current: {
  decisionId: string
  target: BotLinkTarget
  result: Promise<ShowDecisionResult>
} | null = null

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
    toast.info(translate('overhedge.decisions.showMissing', "Couldn't find where this was asked."))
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
    current = null
    revealDecisionCard(mounted)
    return Promise.resolve('shown')
  }
  if (!sessionId) {
    deps.notFound()
    return Promise.resolve('missing')
  }
  if (
    current?.decisionId === decisionId &&
    current.target.sessionId === sessionId &&
    useBotLinkItemTarget.getState().target === current.target
  ) {
    return current.result
  }
  const target: BotLinkTarget = { sessionId, itemId: messageId }
  const result = awaitCard({ from, decisionId, messageId, target }, deps)
  current = { decisionId, target, result }
  useBotLinkItemTarget.setState({ target })
  return result
}

function awaitCard(
  {
    from,
    decisionId,
    messageId,
    target
  }: { from: Element | null; decisionId: string; messageId: string; target: BotLinkTarget },
  deps: ShowDecisionDeps
): Promise<ShowDecisionResult> {
  const started = deps.now()
  let landedAt: number | null = null
  return new Promise((resolve) => {
    const attempt = (): void => {
      if (current?.target !== target) {
        // A later press took over.
        resolve('missing')
        return
      }
      if (useBotLinkItemTarget.getState().target === target) {
        if (deps.now() - started < JUMP_MS) {
          deps.nextFrame(attempt)
          return
        }
        useBotLinkItemTarget.setState({ target: null })
        deps.notFound()
        resolve('missing')
        return
      }
      const card = findNear(from, decisionCardSelector(decisionId))
      if (card) {
        revealDecisionCard(card)
        resolve('shown')
        return
      }
      landedAt ??= deps.now()
      if (deps.now() - landedAt < DRAW_MS) {
        deps.nextFrame(attempt)
        return
      }
      if (findNear(from, `[data-native-chat-row-key="${attributeValue(messageId)}"]`)) {
        // The message landed but its card did not draw (a collapsed or reflowed row).
        deps.notFound()
      }
      // Otherwise the transcript reported the message missing with its own toast.
      resolve('missing')
    }
    deps.nextFrame(attempt)
  })
}
