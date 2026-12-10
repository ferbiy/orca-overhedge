// Overhedge: one `[!DECISION]` block drawn as a card: its number across the chat, the question,
// and the suggested answers as chips plus "Other…". A chip records the answer under the decision's
// stable id in the answers panel above the composer; nothing is sent and focus stays where it is.
// "Other…" turns into a text field right in the card; what is typed there is the same answer the
// panel shows. A decision that is no longer open
// (the person replied since) keeps its card, read-only and without a number; while that reply waits
// in a queued card, the card shows the answer and says it is queued.
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  setDecisionAnswer,
  useDecisionAnswers,
  useQueuedDecisionAnswers
} from './decision-answers-store'
import { NativeChatTranscriptScrollContext } from '../../native-chat/viewport/scroll/native-chat-transcript-scroll-context'
import { DECISION_REVEAL_EVENT } from './decision-pane-dom'

export type OverhedgeDecisionCardProps = {
  /** Stable: `<messageId>#<index>`. */
  decisionId: string
  /** Its number across the chat while open; null once it is no longer open. */
  number: number | null
  /** The agent asked the same question again in a later message; that one is answered instead. */
  askedAgain?: boolean
  /** The question's own markdown, already drawn. */
  question: ReactNode
  /** Plain question text, for labels. */
  questionText: string
  options: readonly string[]
  draftScopeKey: string
}

// Chips keep upstream's pill shape; only layout is ours. A long answer wraps, never shortens.
const CHIP = 'h-auto min-h-7 min-w-0 max-w-full whitespace-normal text-left'

/** "Show where this was asked" scrolls to this card: the transcript stops following its end first,
 *  or a running turn's next growth pins the view back to the bottom. */
function useLeaveEndOnReveal(): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)
  const transcriptScroll = useContext(NativeChatTranscriptScrollContext)
  useEffect(() => {
    const element = ref.current
    const leaveEnd = transcriptScroll?.readerLeavesEnd
    if (!element || !leaveEnd) {
      return undefined
    }
    const onReveal = (): void => leaveEnd()
    element.addEventListener(DECISION_REVEAL_EVENT, onReveal)
    return () => element.removeEventListener(DECISION_REVEAL_EVENT, onReveal)
  }, [transcriptScroll])
  return ref
}

export function OverhedgeDecisionCard({
  decisionId,
  number,
  askedAgain = false,
  question,
  questionText,
  options,
  draftScopeKey
}: OverhedgeDecisionCardProps): React.JSX.Element {
  const t = useTranslate()
  const questionId = useId()
  const rootRef = useLeaveEndOnReveal()
  const answers = useDecisionAnswers(draftScopeKey)
  const queuedAnswers = useQueuedDecisionAnswers(draftScopeKey)
  const open = number !== null
  const queued = open ? undefined : queuedAnswers.get(decisionId)
  const chosen = open ? (answers.get(decisionId)?.trim() ?? '') : (queued ?? '')
  const otherChosen = chosen !== '' && !options.includes(chosen)
  // "Other…" was clicked: the field stays while it is being typed in, and whenever the answer is
  // a typed one, so the card always shows it.
  const [typing, setTyping] = useState(false)
  const field = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (typing) {
      field.current?.focus()
    }
  }, [typing])
  const typed = open ? (answers.get(decisionId) ?? '') : ''
  const showField = open && (typing || (typed !== '' && !options.includes(typed.trim())))
  return (
    <div
      ref={rootRef}
      role="group"
      aria-labelledby={questionId}
      tabIndex={-1}
      data-overhedge-decision={decisionId}
      data-overhedge-decision-open={open ? '' : undefined}
      data-overhedge-decision-queued={queued !== undefined ? '' : undefined}
      className="@container my-3 overflow-hidden rounded-lg border border-status-warning-border outline-none first:mt-0 last:mb-0 transition-[box-shadow,border-color] duration-300 focus-visible:ring-2 focus-visible:ring-ring/50 data-[flash]:border-status-warning data-[flash]:ring-4 data-[flash]:ring-status-warning/35"
    >
      <div className="flex items-start gap-2 bg-status-warning-background px-3 py-2">
        <span
          aria-hidden
          className={
            open
              ? 'mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-full bg-status-warning text-[11px] font-semibold leading-none text-background'
              : 'mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-full border border-status-warning-border text-[11px] leading-none text-muted-foreground'
          }
        >
          {open ? number : null}
        </span>
        <div
          id={questionId}
          className="min-w-0 flex-1 font-medium text-foreground [&_p]:my-0 [&_p+p]:mt-1.5"
        >
          <span className="sr-only">
            {open
              ? t('overhedge.decisions.cardLabel', 'Decision {{value0}}:', { value0: number })
              : t('overhedge.decisions.cardLabelClosed', 'Earlier decision:')}{' '}
          </span>
          {question}
          {askedAgain ? (
            <p className="mt-1 text-xs font-normal text-muted-foreground">
              {t('overhedge.decisions.askedAgain', 'Asked again below')}
            </p>
          ) : null}
          {queued !== undefined ? (
            <p className="mt-1 flex min-w-0 items-start gap-1 text-xs font-normal text-muted-foreground">
              <Clock aria-hidden className="mt-0.5 size-3 shrink-0" />
              <span className="min-w-0 break-words">
                {otherChosen
                  ? t(
                      'overhedge.decisions.queuedOther',
                      'Answer queued: "{{value0}}". It goes when the current turn ends.',
                      { value0: queued }
                    )
                  : t(
                      'overhedge.decisions.queued',
                      'Answer queued. It goes when the current turn ends.'
                    )}
              </span>
            </p>
          ) : null}
        </div>
      </div>
      <div
        // Under the number column; a narrow card gives the pills its whole width.
        className="flex flex-wrap gap-1.5 px-3 pb-2.5 pt-2 pl-[38px] @max-[22.5rem]:pl-3"
        aria-label={t('overhedge.decisions.answersLabel', 'Answers to "{{value0}}"', {
          value0: questionText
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
            disabled={!open}
            aria-pressed={chosen === option}
            className={CHIP}
            onClick={() => setDecisionAnswer(draftScopeKey, decisionId, option)}
          >
            {chosen === option ? <Check aria-hidden className="text-status-warning-text" /> : null}
            <span className="min-w-0 break-words">{option}</span>
          </Button>
        ))}
        {showField ? (
          <div className="flex min-w-0 grow basis-[14rem] items-center">
            <Input
              ref={field}
              data-overhedge-card-answer-input={decisionId}
              density="compact"
              surface="background"
              value={options.includes(typed.trim()) ? '' : typed}
              placeholder={t('overhedge.decisions.typeAnswer', 'Type your answer')}
              aria-label={t('overhedge.decisions.otherLabel', 'Other answer to "{{value0}}"', {
                value0: questionText
              })}
              onChange={(event) =>
                setDecisionAnswer(draftScopeKey, decisionId, event.currentTarget.value)
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === 'Escape') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
              onBlur={() => setTyping(false)}
            />
          </div>
        ) : open ? (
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
            onClick={() => {
              // A picked chip is replaced by what gets typed; start the field empty.
              if (options.includes(chosen)) {
                setDecisionAnswer(draftScopeKey, decisionId, '')
              }
              setTyping(true)
            }}
          >
            {options.length > 0
              ? t('overhedge.decisions.other', 'Other…')
              : t('overhedge.decisions.answer', 'Answer…')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
