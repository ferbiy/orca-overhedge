// Overhedge: the compact "Needs your decision" bar above a structured chat's composer, while the
// latest assistant message has `[!DECISION]` blocks the person hasn't replied to. One line per
// decision, checked once the draft has its `N. ` answer line; "Show" scrolls to the card.
import { useMemo, useRef } from 'react'
import { ArrowUp, Circle, CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type { ParsedDecision } from '../../../../../shared/overhedge-decisions/decision-grammar'
import { answeredDecisionNumbers } from './decision-draft'
import { pendingDecisions, shortDecisionQuestion } from './decision-bar-model'
import { decisionCardKey } from './decision-message-context'
import { useDecisionDraft } from './use-decision-draft'

const FLASH_MS = 1200

/** Scrolls the card into view from anywhere in the same chat pane, and flashes it. */
function showDecisionCard(from: HTMLElement | null, key: string): void {
  const selector = `[data-overhedge-decision="${CSS.escape(key)}"]`
  for (let scope = from?.parentElement ?? null; scope; scope = scope.parentElement) {
    const card = scope.querySelector<HTMLElement>(selector)
    if (card) {
      card.scrollIntoView({ block: 'center', behavior: 'smooth' })
      card.focus({ preventScroll: true })
      card.setAttribute('data-flash', '')
      window.setTimeout(() => card.removeAttribute('data-flash'), FLASH_MS)
      return
    }
  }
}

export function OverhedgeDecisionBarView({
  decisions,
  answered,
  onShow,
  className
}: {
  decisions: readonly ParsedDecision[]
  answered: ReadonlySet<number>
  onShow: (number: number, from: HTMLElement | null) => void
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const root = useRef<HTMLElement | null>(null)
  const done = decisions.filter((decision) => answered.has(decision.number)).length
  return (
    <section
      ref={root}
      data-overhedge-decision-bar=""
      aria-label={t('overhedge.decisions.barLabel', 'Decisions waiting for your answer')}
      className={cn(
        '@container flex min-w-0 flex-col gap-0.5 rounded-lg border border-status-warning-border bg-status-warning-background px-2.5 py-1.5 text-xs text-foreground',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="rounded-full bg-status-warning px-1.5 text-[11px] font-semibold leading-4 text-background">
          {decisions.length}
        </span>
        <span className="shrink-0 font-medium">
          {t('overhedge.decisions.barTitle', 'Needs your decision')}
        </span>
        {/* A narrow bar says "1/2"; the full words return when there is room. */}
        <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
          <span className="@max-[22.5rem]:hidden">
            {t('overhedge.decisions.barProgress', '{{value0}} of {{value1}} answered', {
              value0: done,
              value1: decisions.length
            })}
          </span>
          <span className="hidden @max-[22.5rem]:inline">
            {t('overhedge.decisions.barProgressShort', '{{value0}}/{{value1}}', {
              value0: done,
              value1: decisions.length
            })}
          </span>
        </span>
      </div>
      <ul className="flex min-w-0 flex-col">
        {decisions.map((decision) => {
          const isAnswered = answered.has(decision.number)
          return (
            <li key={decision.number} className="flex min-w-0 items-center gap-1.5">
              {isAnswered ? (
                <CircleCheck aria-hidden className="size-3.5 shrink-0 text-status-success" />
              ) : (
                <Circle aria-hidden className="size-3.5 shrink-0 text-muted-foreground/70" />
              )}
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {decision.number}.
              </span>
              <span
                className={cn('min-w-0 flex-1 truncate', isAnswered && 'text-muted-foreground')}
                title={decision.question}
              >
                <span className="sr-only">
                  {isAnswered
                    ? t('overhedge.decisions.answered', 'Answered:')
                    : t('overhedge.decisions.notAnswered', 'Not answered yet:')}{' '}
                </span>
                {shortDecisionQuestion(decision.question)}
              </span>
              <Button
                type="button"
                variant="ghost-muted"
                size="xs-compact"
                className="shrink-0"
                aria-label={t('overhedge.decisions.showLabel', 'Show decision {{value0}}', {
                  value0: decision.number
                })}
                onClick={() => onShow(decision.number, root.current)}
              >
                {t('overhedge.decisions.show', 'Show')}
                <ArrowUp aria-hidden />
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The bar for one structured chat's draft; renders nothing while no decision waits. */
export function OverhedgeDecisionBar({
  draftScopeKey,
  messages,
  working
}: {
  draftScopeKey: string
  messages: readonly NativeChatMessage[]
  working: boolean
}): React.JSX.Element | null {
  const pending = useMemo(() => pendingDecisions(messages, working), [messages, working])
  const draft = useDecisionDraft(pending ? draftScopeKey : null)
  const answered = useMemo(() => answeredDecisionNumbers(draft), [draft])
  if (!pending) {
    return null
  }
  return (
    <OverhedgeDecisionBarColumn>
      <OverhedgeDecisionBarView
        decisions={pending.decisions}
        answered={answered}
        onShow={(number, from) =>
          showDecisionCard(from, decisionCardKey(pending.messageId, number))
        }
      />
    </OverhedgeDecisionBarColumn>
  )
}

/** The composer's own column (NativeChatComposerField's docked wrappers): the same container, side
 *  gutter and centered `--chat-content-max-width`, so the bar lines up with the box under it at every
 *  pane width instead of spanning the dock edge to edge. */
export function OverhedgeDecisionBarColumn({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  return (
    // data-composer-field carries the gutter's width variable; only the composer's own toolbar
    // reads the attribute, through closest(), so this column never answers for it.
    <div data-composer-field="" className="@container/composer-field shrink-0 bg-chat-pane">
      <div className="native-chat-composer-gutter pt-2">
        <div className="relative mx-auto w-full max-w-(--chat-content-max-width)">{children}</div>
      </div>
    </div>
  )
}
