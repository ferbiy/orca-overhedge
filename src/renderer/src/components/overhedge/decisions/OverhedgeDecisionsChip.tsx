// Overhedge: the decisions panel folded into one chip above the composer ("3 decisions ^"), drawn
// like the worker chip ("2 running ^"): the same raised surface, height, dot and chevron. A decision
// that arrived after folding does not unfold it: the chip takes the decision cards' warning tone,
// adds "1 new", and pulses once as it arrives. A click unfolds the panel.
import { useEffect, useRef, useState } from 'react'
import { ChevronUp } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { WORKER_DOCK_SURFACE_CLASS } from '../../native-chat/tools/tasks/dock/WorkerDockPill'

const FLASH_MS = 1200

export type OverhedgeDecisionsChipProps = {
  count: number
  /** Open decisions that arrived after folding, in order. */
  unseen: readonly string[]
  /** The first open decision: a decision alert's click shows it from here. */
  firstId?: string
  onExpand: () => void
}

/** Pulses once whenever a newer unseen decision arrives while mounted (not on mount). */
function useArrivalFlash(newest: string | null): boolean {
  const [flash, setFlash] = useState(false)
  const last = useRef(newest)
  useEffect(() => {
    if (newest === last.current) {
      return
    }
    last.current = newest
    if (!newest) {
      return
    }
    setFlash(true)
    const timer = window.setTimeout(() => setFlash(false), FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [newest])
  return flash
}

export function OverhedgeDecisionsChip({
  count,
  unseen,
  firstId,
  onExpand
}: OverhedgeDecisionsChipProps): React.JSX.Element {
  const t = useTranslate()
  const fresh = unseen.length > 0
  const flash = useArrivalFlash(unseen.at(-1) ?? null)
  const label = t('overhedge.decisions.chipCount', '{{count}} decisions', {
    count,
    defaultValue_one: '{{count}} decision'
  })
  const news = fresh
    ? t('overhedge.decisions.chipNew', '{{count}} new', {
        count: unseen.length,
        defaultValue_one: '{{count}} new'
      })
    : null
  return (
    <div className="flex min-w-0 justify-center">
      <div
        data-overhedge-decisions-chip=""
        data-fresh={fresh ? '' : undefined}
        data-flash={flash ? '' : undefined}
        className={cn(
          'flex max-w-full overflow-hidden rounded-xl shadow-sm transition-[box-shadow,border-color,background-color] duration-300 motion-reduce:transition-none',
          fresh
            ? 'border border-status-warning-border bg-status-warning-background text-foreground'
            : WORKER_DOCK_SURFACE_CLASS,
          'data-[flash]:border-status-warning data-[flash]:ring-4 data-[flash]:ring-status-warning/35'
        )}
      >
        <button
          type="button"
          data-overhedge-decisions-expand=""
          // A decision alert's click shows the first open decision from here (no row is drawn).
          data-overhedge-decisions-first={firstId}
          aria-expanded={false}
          aria-label={t('overhedge.decisions.chipLabel', '{{label}}, show decisions', {
            label: news ? `${label}, ${news}` : label
          })}
          className="flex h-6 w-full min-w-0 items-center justify-start gap-2 rounded-[inherit] pr-2.5 pl-3 text-xs whitespace-nowrap hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={onExpand}
        >
          <span
            aria-hidden="true"
            className="inline-flex size-3 shrink-0 items-center justify-center"
          >
            <span className="block size-2 rounded-full bg-status-warning" />
          </span>
          <span className="flex h-[1lh] min-w-0 flex-wrap overflow-hidden">
            <span className={news ? 'shrink-0' : 'min-w-0 truncate'}>{label}</span>
            {/* Short of room, "1 new" drops out whole rather than being cut. */}
            {news ? (
              <span className="shrink-0 font-medium text-status-warning-text">{`\u00a0\u00b7 ${news}`}</span>
            ) : null}
          </span>
          <ChevronUp aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
        </button>
      </div>
    </div>
  )
}
