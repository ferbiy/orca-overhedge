// Overhedge: the answers panel above a structured chat's composer. It lists the chat's open
// decisions (numbered across messages) with the person's answer to each: picked on a card, or typed
// here, editable and removable. The answers go out with the next message, quoted above whatever
// was typed, or alone through "Send answers". It sits in the composer's own column, or, with three
// or more decisions, in a popover (OverhedgeDecisionsPopover) that also offers the quick answers.
// Questions and answers wrap; nothing is cut off.
import { useRef } from 'react'
import { ArrowUp, Check, ChevronDown, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  answeredCount,
  type SessionDecision
} from '../../../../../shared/overhedge-decisions/decision-session'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export type OverhedgeDecisionAnswersViewProps = {
  decisions: readonly SessionDecision[]
  answers: ReadonlyMap<string, string>
  onChange: (id: string, answer: string) => void
  onRemove: (id: string) => void
  /** Sends the answers alone; absent where nothing can be sent now. */
  onSend?: () => void
  /** Brings the transcript to where the decision was asked; `from` is the panel. */
  onShow?: (decision: SessionDecision, from: HTMLElement | null) => void
  /** Draws each decision's suggested answers under its question (the popover: no card in view). */
  withOptions?: boolean
  /** Folds the panel into its chip; absent where it cannot fold (inside the popover). */
  onCollapse?: () => void
  className?: string
}

export function OverhedgeDecisionAnswersView({
  decisions,
  answers,
  onChange,
  onRemove,
  onSend,
  onShow,
  withOptions = false,
  onCollapse,
  className
}: OverhedgeDecisionAnswersViewProps): React.JSX.Element {
  const t = useTranslate()
  const root = useRef<HTMLElement | null>(null)
  const done = answeredCount(decisions, answers)
  return (
    <section
      ref={root}
      data-overhedge-decision-bar=""
      aria-label={t('overhedge.decisions.barLabel', 'Decisions waiting for your answer')}
      className={cn(
        // The tint is see-through: a canvas base keeps the scroll glow behind the panel.
        '@container flex min-w-0 flex-col gap-1.5 rounded-lg border border-status-warning-border bg-chat-canvas bg-[linear-gradient(var(--status-warning-background),var(--status-warning-background))] px-2.5 py-2 text-xs text-foreground',
        className
      )}
    >
      {/* In the popover the list scrolls; the header with "Send answers" stays on top. */}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1',
          withOptions && 'sticky top-0 z-10 bg-status-warning-background py-1'
        )}
      >
        {/* The fold arrow, the count and the title stay together; a narrow panel wraps the title. */}
        <span className="flex min-w-0 items-center gap-2">
          {onCollapse ? <DecisionsHideButton onCollapse={onCollapse} /> : null}
          <span className="shrink-0 rounded-full bg-status-warning px-1.5 text-[11px] font-semibold leading-4 text-background">
            {decisions.length}
          </span>
          <span className="min-w-0 break-words font-medium">
            {t('overhedge.decisions.barTitle', 'Needs your decision')}
          </span>
        </span>
        {/* The count and "Send answers" stay together at the end; in a narrow panel they wrap
            to their own line, still at the end, and the count reads "1/2". */}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <span className="text-muted-foreground tabular-nums">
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
          {onSend && done > 0 ? (
            <Button type="button" variant="outline" size="xs" onClick={onSend}>
              {t('overhedge.decisions.sendAnswers', 'Send answers')}
            </Button>
          ) : null}
        </span>
      </div>
      {/* Each question with its answers reads as its own block: more room and a faint rule
          between rows, more where the quick answers make each row taller. */}
      <ul
        className={cn(
          'flex min-w-0 flex-col divide-y divide-status-warning-border/40',
          withOptions ? '[&>li]:py-2.5' : '[&>li]:py-1.5'
        )}
      >
        {decisions.map((decision) => {
          const answer = answers.get(decision.id)
          return (
            <li
              key={decision.id}
              data-overhedge-answer-row={decision.id}
              className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1"
            >
              {/* The question and the answer field sit side by side, and stack when narrow. */}
              <span className="flex min-w-0 grow basis-[16rem] items-start gap-1.5">
                <span className="shrink-0 pt-0.5 tabular-nums text-muted-foreground">
                  {decision.number}.
                </span>
                <span className="min-w-0 flex-1 pt-0.5 break-words">{decision.question}</span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost-muted"
                      size="icon-xs"
                      data-overhedge-decision-show={decision.id}
                      aria-label={t(
                        'overhedge.decisions.showLabel',
                        'Show where decision {{value0}} was asked',
                        { value0: decision.number }
                      )}
                      onClick={() => onShow?.(decision, root.current)}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    {t('overhedge.decisions.showTooltip', 'Show where this was asked')}
                  </TooltipContent>
                </Tooltip>
              </span>
              {withOptions && decision.options.length > 0 ? (
                <DecisionQuickAnswers
                  decision={decision}
                  chosen={answer?.trim() ?? ''}
                  onPick={(option) => onChange(decision.id, option)}
                />
              ) : null}
              <div className="relative flex min-w-0 grow basis-[12rem] items-center">
                <Input
                  data-overhedge-answer-input={decision.id}
                  density="compact"
                  surface="background"
                  adornment={answer !== undefined ? 'trailing' : 'none'}
                  value={answer ?? ''}
                  placeholder={t('overhedge.decisions.answerPlaceholder', 'Pick above or type')}
                  aria-label={t('overhedge.decisions.answerFor', 'Answer to "{{value0}}"', {
                    value0: decision.question
                  })}
                  onChange={(event) => onChange(decision.id, event.currentTarget.value)}
                />
                {answer !== undefined ? (
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="icon-xs"
                    className="absolute right-0.5"
                    aria-label={t(
                      'overhedge.decisions.removeAnswer',
                      'Remove the answer to "{{value0}}"',
                      { value0: decision.question }
                    )}
                    onClick={() => onRemove(decision.id)}
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Folds the panel into its chip; the fold arrow leads the heading, pointing down while open. */
export function DecisionsHideButton({
  onCollapse,
  className
}: {
  onCollapse: () => void
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('overhedge.decisions.hide', 'Hide decisions')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          data-overhedge-decisions-hide=""
          aria-label={label}
          aria-expanded
          className={cn('-ml-1', className)}
          onClick={onCollapse}
        >
          <ChevronDown aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** A decision's suggested answers as pills, as on its card; a long answer wraps. */
function DecisionQuickAnswers({
  decision,
  chosen,
  onPick
}: {
  decision: SessionDecision
  chosen: string
  onPick: (option: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      role="toolbar"
      data-overhedge-answer-options={decision.id}
      aria-label={t('overhedge.decisions.answersLabel', 'Answers to "{{value0}}"', {
        value0: decision.question
      })}
      className="order-last flex w-full min-w-0 flex-wrap gap-1.5 pl-[18px]"
    >
      {decision.options.map((option) => (
        <Button
          key={option}
          type="button"
          variant={chosen === option ? 'secondary' : 'outline'}
          size="pill"
          aria-pressed={chosen === option}
          className="h-auto min-h-6 min-w-0 max-w-full whitespace-normal text-left"
          onClick={() => onPick(option)}
        >
          {chosen === option ? <Check aria-hidden className="text-status-warning-text" /> : null}
          <span className="min-w-0 break-words">{option}</span>
        </Button>
      ))}
    </div>
  )
}

/** The composer's own column (NativeChatComposerField's docked wrappers): the same container, side
 *  gutter and centered `--chat-content-max-width`, so the panel lines up with the box under it at
 *  every pane width instead of spanning the dock edge to edge. */
export function OverhedgeDecisionAnswersColumn({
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
