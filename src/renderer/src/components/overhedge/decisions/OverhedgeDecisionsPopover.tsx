// Overhedge: where the answers panel goes above the composer. One or two open decisions stay
// inline; three or more fold into one compact button ("7 decisions · 2 answered") that opens the
// full list in a popover above the composer. Answers live in the chat's store, so closing keeps
// them; "Send answers" sends and closes; the arrow closes and then scrolls to the card. Either form
// folds into a chip ("3 decisions ^", OverhedgeDecisionsChip) by its leading hide arrow.
import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { answeredCount } from '../../../../../shared/overhedge-decisions/decision-session'
import { findNear } from './decision-pane-dom'
import {
  DecisionsHideButton,
  OverhedgeDecisionAnswersView,
  type OverhedgeDecisionAnswersViewProps
} from './OverhedgeDecisionAnswers'
import { OverhedgeDecisionsChip } from './OverhedgeDecisionsChip'

/** At most this many open decisions show inline; more fold into the button. */
export const INLINE_DECISIONS_MAX = 2

/** The popover's cap: this share of the chat's height. */
const CHAT_HEIGHT_SHARE = 0.7

export type OverhedgeDecisionAnswersDockProps = OverhedgeDecisionAnswersViewProps & {
  /** Fixtures: the popover starts open. */
  defaultOpen?: boolean
  /** Folded into the chip: the decisions that arrived since make it stand out. */
  collapsed?: { unseen: readonly string[]; onExpand: () => void }
}

export function OverhedgeDecisionAnswersDock({
  defaultOpen,
  collapsed,
  onCollapse,
  ...props
}: OverhedgeDecisionAnswersDockProps): React.JSX.Element {
  // Folding or unfolding by hand moves focus to the control that undoes it.
  const root = useRef<HTMLDivElement | null>(null)
  const focusNext = useRef<string | null>(null)
  useLayoutEffect(() => {
    const selector = focusNext.current
    focusNext.current = null
    if (selector) {
      root.current?.querySelector<HTMLElement>(selector)?.focus()
    }
  })
  const fold = onCollapse
    ? () => {
        focusNext.current = '[data-overhedge-decisions-expand]'
        onCollapse()
      }
    : undefined
  return (
    <div ref={root} className="contents">
      {collapsed ? (
        <OverhedgeDecisionsChip
          count={props.decisions.length}
          unseen={collapsed.unseen}
          firstId={props.decisions[0]?.id}
          onExpand={() => {
            focusNext.current = '[data-overhedge-decisions-hide]'
            collapsed.onExpand()
          }}
        />
      ) : props.decisions.length <= INLINE_DECISIONS_MAX ? (
        <OverhedgeDecisionAnswersView {...props} onCollapse={fold} />
      ) : (
        <OverhedgeDecisionsPopover {...props} onCollapse={fold} defaultOpen={defaultOpen} />
      )}
    </div>
  )
}

/** About 70% of this chat's height (its transcript), as a CSS length. */
function popoverMaxHeight(from: Element | null): string {
  const transcript = findNear(from, '[data-native-chat-scroll]')
  const height = transcript?.clientHeight ?? 0
  const cap = height > 0 ? `${Math.round(height * CHAT_HEIGHT_SHARE)}px` : '70vh'
  return `min(${cap}, var(--radix-popover-content-available-height, 100vh))`
}

function OverhedgeDecisionsPopover({
  decisions,
  answers,
  onSend,
  onShow,
  onCollapse,
  defaultOpen = false,
  ...rest
}: OverhedgeDecisionAnswersDockProps): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(defaultOpen)
  const [maxHeight, setMaxHeight] = useState<string | undefined>(undefined)
  const trigger = useRef<HTMLButtonElement | null>(null)
  // Closing for the arrow: focus stays on the card it scrolled to instead of returning here.
  const closingToShow = useRef(false)
  const done = answeredCount(decisions, answers)
  const label = t('overhedge.decisions.barLabel', 'Decisions waiting for your answer')
  const onOpenChange = (next: boolean): void => {
    if (next) {
      setMaxHeight(popoverMaxHeight(trigger.current))
    }
    setOpen(next)
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {/* The bar: the list opens from its left part; "Send answers" sits on the bar itself, so
          answers picked on the cards go without opening the list. The popover lines up with the
          whole bar. */}
      <PopoverAnchor asChild>
        <div className="flex h-7 w-full min-w-0 items-center rounded-lg border border-status-warning-border bg-status-warning-background pr-0.5 transition-colors hover:border-status-warning">
          {onCollapse ? <DecisionsHideButton onCollapse={onCollapse} className="ml-1" /> : null}
          <PopoverTrigger asChild>
            <button
              ref={trigger}
              type="button"
              data-overhedge-decisions-button=""
              // A decision alert's click shows the first open decision from here (no row is drawn).
              data-overhedge-decisions-first={decisions[0]?.id}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={cn(
                'flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg pr-2.5 text-left text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                onCollapse ? 'pl-1' : 'pl-2.5'
              )}
            >
              <span className="rounded-full bg-status-warning px-1.5 text-[11px] font-semibold leading-4 text-background">
                {decisions.length}
              </span>
              <span className="min-w-0 font-medium whitespace-nowrap tabular-nums">
                {t(
                  'overhedge.decisions.popoverButton',
                  '{{value0}} decisions · {{value1}} answered',
                  {
                    value0: decisions.length,
                    value1: done
                  }
                )}
              </span>
              <ChevronUp
                aria-hidden
                className={
                  open
                    ? 'ml-auto size-3.5 shrink-0 rotate-180 text-muted-foreground transition-transform'
                    : 'ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform'
                }
              />
            </button>
          </PopoverTrigger>
          {onSend && done > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              data-overhedge-decisions-send=""
              onClick={() => {
                onSend()
                setOpen(false)
              }}
            >
              {t('overhedge.decisions.sendAnswers', 'Send answers')}
            </Button>
          ) : null}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={6}
        tone="panel"
        wheelScroll
        aria-label={label}
        data-overhedge-decisions-popover=""
        className="w-(--radix-popover-trigger-width)"
        onCloseAutoFocus={(event) => {
          if (closingToShow.current) {
            closingToShow.current = false
            event.preventDefault()
          }
        }}
      >
        {/* The list scrolls inside; the popover itself keeps upstream's surface. */}
        <div
          className="scrollbar-sleek overflow-y-auto overscroll-contain"
          style={{ maxHeight: maxHeight ?? popoverMaxHeight(null) }}
        >
          <OverhedgeDecisionAnswersView
            {...rest}
            decisions={decisions}
            answers={answers}
            withOptions
            className="rounded-[10px] border-0"
            onSend={
              onSend
                ? () => {
                    onSend()
                    setOpen(false)
                  }
                : undefined
            }
            onShow={(decision) => {
              closingToShow.current = true
              setOpen(false)
              // The popover is portaled: the trigger is what sits in this chat's pane.
              onShow?.(decision, trigger.current)
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
