// Overhedge: one `[!DECISION]` block drawn as a card: its number, the question, and the suggested
// answers as chips plus "Other…". A chip writes `N. <answer>` into the composer draft (replacing
// that decision's line), never sends, and leaves focus where it is.
import { useId, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { decisionAnswerInDraft } from './decision-draft'
import { decisionCardKey } from './decision-message-context'
import {
  answerDecisionInDraft,
  promptDecisionInDraft,
  useDecisionDraft
} from './use-decision-draft'

export type OverhedgeDecisionCardProps = {
  messageId: string
  number: number
  /** The question's own markdown, already drawn. */
  question: ReactNode
  /** Plain question text, for labels. */
  questionText: string
  options: readonly string[]
  draftScopeKey: string
}

const CHIP =
  'h-auto min-h-6 max-w-full whitespace-normal break-words rounded-full px-2.5 py-0.5 text-left text-xs font-normal leading-snug'

export function OverhedgeDecisionCard({
  messageId,
  number,
  question,
  questionText,
  options,
  draftScopeKey
}: OverhedgeDecisionCardProps): React.JSX.Element {
  const t = useTranslate()
  const questionId = useId()
  const draft = useDecisionDraft(draftScopeKey)
  const chosen = decisionAnswerInDraft(draft, number)
  const otherChosen = chosen !== null && !options.includes(chosen)
  return (
    <div
      role="group"
      aria-labelledby={questionId}
      tabIndex={-1}
      data-overhedge-decision={decisionCardKey(messageId, number)}
      className="my-3 overflow-hidden rounded-lg border border-status-warning-border outline-none first:mt-0 last:mb-0 focus-visible:ring-2 focus-visible:ring-ring/50 data-[flash]:ring-2 data-[flash]:ring-status-warning/60"
    >
      <div className="flex items-start gap-2 bg-status-warning-background px-3 py-2">
        <span
          aria-hidden
          className="mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-full bg-status-warning text-[11px] font-semibold leading-none text-background"
        >
          {number}
        </span>
        <div
          id={questionId}
          className="min-w-0 flex-1 font-medium text-foreground [&_p]:my-0 [&_p+p]:mt-1.5"
        >
          <span className="sr-only">
            {t('overhedge.decisions.cardLabel', 'Decision {{value0}}:', { value0: number })}{' '}
          </span>
          {question}
        </div>
      </div>
      <div
        className="flex flex-wrap gap-1.5 px-3 pb-2.5 pt-2 pl-[38px]"
        aria-label={t('overhedge.decisions.answersLabel', 'Answers to decision {{value0}}', {
          value0: number
        })}
        role="toolbar"
      >
        {options.map((option) => (
          <Button
            key={option}
            type="button"
            variant="outline"
            size="xs"
            aria-pressed={chosen === option}
            title={t(
              'overhedge.decisions.chipTitle',
              'Put "{{value0}}. {{value1}}" in your reply',
              {
                value0: number,
                value1: option
              }
            )}
            className={cn(
              CHIP,
              chosen === option &&
                'border-status-warning bg-status-warning-background text-foreground hover:bg-status-warning-background dark:border-status-warning dark:bg-status-warning-background'
            )}
            onClick={() => answerDecisionInDraft(draftScopeKey, number, option)}
          >
            {option}
          </Button>
        ))}
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-pressed={otherChosen}
          aria-label={t('overhedge.decisions.otherLabel', 'Other answer to "{{value0}}"', {
            value0: questionText
          })}
          className={cn(
            CHIP,
            'border-dashed text-muted-foreground',
            otherChosen && 'border-status-warning text-foreground dark:border-status-warning'
          )}
          onClick={() => promptDecisionInDraft(draftScopeKey, number)}
        >
          {options.length > 0
            ? t('overhedge.decisions.other', 'Other…')
            : t('overhedge.decisions.answer', 'Answer…')}
        </Button>
      </div>
    </div>
  )
}
