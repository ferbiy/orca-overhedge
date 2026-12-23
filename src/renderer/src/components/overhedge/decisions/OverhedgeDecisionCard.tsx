// Overhedge: one `[!DECISION]` block drawn as a card: its number across the chat, the question,
// and the suggested answers as chips plus "Other…". A chip records the answer under the decision's
// stable id in the answers panel above the composer; nothing is sent and focus stays where it is.
// "Other…" turns into a text field right in the card; what is typed there is the same answer the
// panel shows. A decision that is no longer open
// (the person replied since) keeps its card, read-only and without a number; while that reply waits
// in a queued card, the card shows the answer and says it is queued.
// The card folds to one line: by default once it is answered or no longer open, never while it
// waits for an answer. A fold or unfold by hand wins and is remembered (decision-collapse-store).
import { useContext, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Check, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  setDecisionAnswer,
  useDecisionAnswers,
  useQueuedDecisionAnswers
} from './decision-answers-store'
import { NativeChatTranscriptScrollContext } from '../../native-chat/viewport/scroll/native-chat-transcript-scroll-context'
import { WORKER_DOCK_SURFACE_CLASS } from '../../native-chat/tools/tasks/dock/WorkerDockPill'
import { DECISION_REVEAL_EVENT, scrollTranscriptToCard } from './decision-pane-dom'
import { setDecisionCardFold, useDecisionCardFold } from './decision-collapse-store'
import { useOpenDecisionsKnown } from './decision-session-store'
import { useDecisionTyping } from './use-decision-typing'
import { DecisionFoldedLine, DecisionFoldToggle } from './OverhedgeDecisionCardFold'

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

/** "Show where this was asked" scrolls to this card with the transcript's own jump. */
function useTranscriptReveal(): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)
  const transcriptScroll = useContext(NativeChatTranscriptScrollContext)
  useEffect(() => {
    const element = ref.current
    const scrollMessageToTop = transcriptScroll?.scrollMessageToTop
    if (!element || !scrollMessageToTop) {
      return undefined
    }
    const onReveal = (event: Event): void => {
      event.preventDefault()
      // A jump still reading history would land later and pull the view away.
      transcriptScroll?.beginNavigation?.()
      scrollTranscriptToCard(element, scrollMessageToTop)
    }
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
  const rootRef = useTranscriptReveal()
  const answers = useDecisionAnswers(draftScopeKey)
  const queuedAnswers = useQueuedDecisionAnswers(draftScopeKey)
  const open = number !== null
  const queued = open ? undefined : queuedAnswers.get(decisionId)
  const chosen = open ? (answers.get(decisionId)?.trim() ?? '') : (queued ?? '')
  const otherChosen = chosen !== '' && !options.includes(chosen)
  // "Other…" was clicked: the field stays while it is being typed in, and whenever the answer is
  // a typed one, so the card always shows it.
  const { typing, setTyping, onFieldBlur } = useDecisionTyping()
  const field = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (typing) {
      field.current?.focus()
    }
  }, [typing])
  const known = useOpenDecisionsKnown(draftScopeKey)
  const byDefault = chosen !== '' || (known && !open) ? 'folded' : 'open'
  const fold = useDecisionCardFold(draftScopeKey, decisionId)
  const folded = !typing && (fold ?? byDefault) === 'folded'
  const transcriptScroll = useContext(NativeChatTranscriptScrollContext)
  const bodyId = useId()
  const body = useRef<HTMLDivElement | null>(null)
  const toggle = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    // The picked answer folded away under the focus: keep the keyboard's place on this card.
    if (folded && body.current?.contains(document.activeElement)) {
      toggle.current?.focus({ preventScroll: true })
    }
  }, [folded])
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
      data-overhedge-decision-folded={folded ? '' : undefined}
      className={cn(
        '@container overflow-hidden outline-none first:mt-0 last:mb-0 transition-[box-shadow,border-color] duration-300 focus-visible:ring-2 focus-visible:ring-ring/50 data-[flash]:border-status-warning data-[flash]:ring-4 data-[flash]:ring-status-warning/35',
        folded
          ? cn(WORKER_DOCK_SURFACE_CLASS, 'my-1.5 rounded-xl shadow-sm')
          : 'my-3 rounded-lg border border-status-warning-border'
      )}
    >
      <div
        className={cn(
          'flex gap-2 pl-3',
          folded
            ? 'relative h-6 items-center rounded-[inherit] pr-7.5 hover:bg-accent'
            : 'items-start bg-status-warning-background py-2 pr-3'
        )}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-[18px] shrink-0 place-items-center rounded-full text-[11px] leading-none',
            !folded && 'mt-[3px]',
            open
              ? 'bg-status-warning font-semibold text-background'
              : 'border border-status-warning-border text-muted-foreground'
          )}
        >
          {open ? number : null}
        </span>
        <div
          id={questionId}
          hidden={folded}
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
        {folded ? (
          <DecisionFoldedLine
            questionText={questionText}
            answer={chosen}
            queued={queued !== undefined}
            askedAgain={askedAgain}
          />
        ) : null}
        <DecisionFoldToggle
          ref={toggle}
          folded={folded}
          controls={bodyId}
          questionText={questionText}
          answer={chosen}
          onToggle={() => {
            // Opening by hand stops following the end, so the card stays put and opens downward.
            if (folded) {
              transcriptScroll?.readerLeavesEnd()
            }
            setTyping(false)
            setDecisionCardFold(draftScopeKey, decisionId, folded ? 'open' : 'folded', byDefault)
          }}
        />
      </div>
      <div
        ref={body}
        id={bodyId}
        hidden={folded}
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
            onClick={() => {
              setTyping(false)
              setDecisionAnswer(draftScopeKey, decisionId, option)
            }}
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
                  // Leaves the field; the card then folds around the toggle.
                  toggle.current?.focus({ preventScroll: true })
                }
              }}
              onBlur={onFieldBlur}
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
