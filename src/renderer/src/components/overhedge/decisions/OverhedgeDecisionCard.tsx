// Overhedge: one `[!DECISION]` block drawn as a card: its number, the question, and the suggested
// answers as chips plus "Other…". A chip writes `N. <answer>` into the composer draft (replacing
// that decision's line), never sends, and leaves focus where it is.
import { useId, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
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

// Chips keep upstream's pill shape; only layout is ours. A long answer shortens, its title whole.
const CHIP = 'min-w-0 max-w-full'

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
      className="@container my-3 overflow-hidden rounded-lg border border-status-warning-border outline-none first:mt-0 last:mb-0 focus-visible:ring-2 focus-visible:ring-ring/50 data-[flash]:ring-2 data-[flash]:ring-status-warning/60"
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
        // Under the number column; a narrow card gives the pills its whole width.
        className="flex flex-wrap gap-1.5 px-3 pb-2.5 pt-2 pl-[38px] @max-[22.5rem]:pl-3"
        aria-label={t('overhedge.decisions.answersLabel', 'Answers to decision {{value0}}', {
          value0: number
        })}
        role="toolbar"
      >
        {options.map((option) => (
          <Button
            key={option}
            type="button"
            // The picked answer fills, as a pressed toggle does.
            variant={chosen === option ? 'secondary' : 'outline'}
            size="pill"
            aria-pressed={chosen === option}
            title={t(
              'overhedge.decisions.chipTitle',
              'Put "{{value0}}. {{value1}}" in your reply',
              { value0: number, value1: option }
            )}
            className={CHIP}
            onClick={() => answerDecisionInDraft(draftScopeKey, number, option)}
          >
            {chosen === option ? <Check aria-hidden className="text-status-warning-text" /> : null}
            <span className="truncate">{option}</span>
          </Button>
        ))}
        <Button
          type="button"
          // Quiet beside suggested answers; the one action when there are none.
          variant={options.length > 0 ? 'ghost-muted' : 'outline'}
          size="pill"
          aria-pressed={otherChosen}
          aria-label={t('overhedge.decisions.otherLabel', 'Other answer to "{{value0}}"', {
            value0: questionText
          })}
          className={CHIP}
          onClick={() => promptDecisionInDraft(draftScopeKey, number)}
        >
          {otherChosen ? <Check aria-hidden className="text-status-warning-text" /> : null}
          {options.length > 0
            ? t('overhedge.decisions.other', 'Other\u2026')
            : t('overhedge.decisions.answer', 'Answer\u2026')}
        </Button>
      </div>
    </div>
  )
}
