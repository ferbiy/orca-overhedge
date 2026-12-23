// Overhedge: "Show where this was asked": a mounted card is shown at once, any other through upstream's
// link jump, which reads older history in; its card is then awaited and shown.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { HistoryJumpResult } from '@/components/native-chat/viewport/navigation/use-native-chat-history-jump'
import {
  consumeBotLinkItem,
  useBotLinkItemTarget,
  type BotLinkTarget
} from '@/lib/agent-session/open/bot-link-item-target'
import {
  TRANSCRIPT_NAVIGATION_EVENT,
  attributeValue,
  decisionCardSelector,
  findNear,
  revealDecisionCard
} from './decision-pane-dom'

/** From the message landing to its card drawing. */
const DRAW_MS = 4000
const JUMP_MS = 60_000

type Jump = {
  decisionId: string
  target: BotLinkTarget
  withdrawn: boolean
  /** Ends it in the transcript, once the transcript has taken it. */
  cancel?: () => void
  /** Where the focus was at the press. */
  focused: Element | null
  result: Promise<ShowDecisionResult>
}

/** The jump under way. Pressing its arrow again joins it: a new one would start paging over. */
let current: Jump | null = null

/** Ends the jump under way, in the transcript too: it would otherwise still land later. */
function withdrawJump(): void {
  const jump = current
  current = null
  if (jump) {
    jump.withdrawn = true
    consumeBotLinkItem(jump.target)
    jump.cancel?.()
  }
}

/** A slow jump must not take the keyboard from where the person has gone since. */
function mayTakeFocus(focused: Element | null): boolean {
  const active = document.activeElement
  return (
    active === null ||
    active === document.body ||
    (active === focused && !active.closest('input, textarea, [contenteditable]'))
  )
}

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
    withdrawJump()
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
    current.focused = document.activeElement
    return current.result
  }
  withdrawJump()
  let outcome: HistoryJumpResult | null = null
  const target: BotLinkTarget = {
    sessionId,
    itemId: messageId,
    started: (cancel) => {
      jump.cancel = cancel
    },
    settled: (result) => {
      outcome = result
    }
  }
  const { promise: result, resolve } = Promise.withResolvers<ShowDecisionResult>()
  const jump: Jump = {
    decisionId,
    target,
    withdrawn: false,
    focused: document.activeElement,
    result
  }
  current = jump

  const onNavigation = (event: Event): void => {
    if (event.target === findNear(from, '[data-native-chat-scroll]')) {
      withdrawJump()
    }
  }
  window.addEventListener(TRANSCRIPT_NAVIGATION_EVENT, onNavigation)
  const finish = (shown: ShowDecisionResult): void => {
    window.removeEventListener(TRANSCRIPT_NAVIGATION_EVENT, onNavigation)
    if (current === jump) {
      current = null
    }
    resolve(shown)
  }

  const started = deps.now()
  let landedAt: number | null = null
  const attempt = (): void => {
    const linked = useBotLinkItemTarget.getState().target
    if (jump.withdrawn || (linked !== target && (outcome === null || linked !== null))) {
      // Another arrow, another link or the reader took over.
      finish('missing')
      return
    }
    if (outcome === null) {
      if (deps.now() - started < JUMP_MS) {
        deps.nextFrame(attempt)
        return
      }
      withdrawJump()
      deps.notFound()
      finish('missing')
      return
    }
    if (outcome !== 'landed') {
      // The transcript toasts a message it cannot find; an aborted jump was given up on purpose.
      if (outcome === 'superseded') {
        deps.notFound()
      }
      finish('missing')
      return
    }
    const card = findNear(from, decisionCardSelector(decisionId))
    if (card) {
      finish('shown')
      revealDecisionCard(card, mayTakeFocus(jump.focused))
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
    finish('missing')
  }
  useBotLinkItemTarget.setState({ target })
  deps.nextFrame(attempt)
  return result
}
