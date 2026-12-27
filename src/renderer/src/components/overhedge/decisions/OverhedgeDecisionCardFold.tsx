// Overhedge: a decision card folded to one line, drawn like the decisions chip: the card's number
// badge, the question cut to fit, the answer if there is one, and a chevron. The chevron is one
// button in both states, so focus stays on it; folded, it covers the whole line.
import type { Ref } from 'react'
import { Check, ChevronDown, ChevronUp, Clock } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'

/** The folded line's text. Hidden from assistive tech: the toggle's label says all of it. */
export function DecisionFoldedLine({
  questionText,
  answer,
  queued,
  askedAgain
}: {
  questionText: string
  answer: string
  queued: boolean
  askedAgain: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const AnswerIcon = queued ? Clock : Check
  return (
    <span aria-hidden className="flex min-w-0 flex-1 items-center gap-2 text-xs">
      <span className="min-w-0 flex-1 truncate">{questionText}</span>
      {answer !== '' ? (
        <span className="flex max-w-[45%] shrink-0 items-center gap-1 text-muted-foreground">
          <AnswerIcon
            className={cn('size-3 shrink-0', queued ? undefined : 'text-status-warning-text')}
          />
          {/* A narrow line keeps the mark and gives the question the room. */}
          <span className="min-w-0 truncate @max-[17rem]:hidden">{answer}</span>
        </span>
      ) : askedAgain ? (
        <span className="shrink-0 text-muted-foreground @max-[22.5rem]:hidden">
          {t('overhedge.decisions.askedAgain', 'Asked again below')}
        </span>
      ) : null}
    </span>
  )
}

export function DecisionFoldToggle({
  ref,
  folded,
  controls,
  questionText,
  answer,
  onToggle
}: {
  ref: Ref<HTMLButtonElement>
  folded: boolean
  controls: string
  questionText: string
  answer: string
  onToggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = !folded
    ? t('overhedge.decisions.foldCard', 'Hide decision "{{value0}}"', { value0: questionText })
    : answer !== ''
      ? t(
          'overhedge.decisions.unfoldCardAnswered',
          'Show decision "{{value0}}", answered "{{value1}}"',
          { value0: questionText, value1: answer }
        )
      : t('overhedge.decisions.unfoldCard', 'Show decision "{{value0}}"', { value0: questionText })
  const Chevron = folded ? ChevronDown : ChevronUp
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          ref={ref}
          type="button"
          data-overhedge-decision-fold=""
          aria-label={label}
          aria-expanded={!folded}
          aria-controls={controls}
          className={cn(
            'flex items-center text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            folded
              ? 'absolute inset-0 justify-end rounded-[inherit] pr-2.5'
              : '-mr-1 size-6 shrink-0 justify-center rounded-md hover:bg-accent hover:text-accent-foreground'
          )}
          onClick={onToggle}
        >
          <Chevron aria-hidden className="size-3 shrink-0" />
        </button>
      </TooltipTrigger>
      {/* The folded line names itself. */}
      {folded ? null : (
        <TooltipContent side="top" sideOffset={4}>
          {t('overhedge.decisions.foldCardTooltip', 'Hide decision')}
        </TooltipContent>
      )}
    </Tooltip>
  )
}
