// Overhedge: the answers panel above a structured chat's composer. It lists the chat's open
// decisions (numbered across messages) with the person's answer to each: picked on a card, or typed
// here, editable and removable. The answers go out with the next message, quoted above whatever
// was typed, or alone through "Send answers". It sits in the composer's own column.
import { useRef } from 'react'
import { ArrowUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  answeredCount,
  type SessionDecision
} from '../../../../../shared/overhedge-decisions/decision-session'
import { showDecisionCard } from './decision-pane-dom'

export type OverhedgeDecisionAnswersViewProps = {
  decisions: readonly SessionDecision[]
  answers: ReadonlyMap<string, string>
  onChange: (id: string, answer: string) => void
  onRemove: (id: string) => void
  /** Sends the answers alone; absent where nothing can be sent now. */
  onSend?: () => void
  className?: string
}

export function OverhedgeDecisionAnswersView({
  decisions,
  answers,
  onChange,
  onRemove,
  onSend,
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
        '@container flex min-w-0 flex-col gap-1.5 rounded-lg border border-status-warning-border bg-status-warning-background px-2.5 py-2 text-xs text-foreground',
        className
      )}
    >
      {/* Wraps in a narrow panel: "Send answers" then takes its own line instead of overflowing. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="rounded-full bg-status-warning px-1.5 text-[11px] font-semibold leading-4 text-background">
          {decisions.length}
        </span>
        <span className="shrink-0 font-medium">
          {t('overhedge.decisions.barTitle', 'Needs your decision')}
        </span>
        {/* A narrow panel says "1/2"; the full words return when there is room. */}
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
        {onSend && done > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="ml-auto shrink-0"
            onClick={onSend}
          >
            {t('overhedge.decisions.sendAnswers', 'Send answers')}
          </Button>
        ) : null}
      </div>
      <ul className="flex min-w-0 flex-col gap-1">
        {decisions.map((decision) => {
          const answer = answers.get(decision.id)
          return (
            <li
              key={decision.id}
              data-overhedge-answer-row={decision.id}
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
            >
              <button
                type="button"
                title={decision.question}
                aria-label={t('overhedge.decisions.showLabel', 'Show decision {{value0}}', {
                  value0: decision.number
                })}
                onClick={() => showDecisionCard(root.current, decision.id)}
                className="group flex min-w-0 grow basis-[16rem] items-center gap-1.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {decision.number}.
                </span>
                <span className="min-w-0 truncate">{decision.question}</span>
                <ArrowUp
                  aria-hidden
                  className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              </button>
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
