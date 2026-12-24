// Overhedge: the versions at the bottom of the window. Presentational; its popover lists every host.
import { Package } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../../status-bar/composition/status-bar-context-menu-policy'
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover'
import type { UpdateBadgeSummary } from './update-badge-summary'

/** More would push the rest of the bar away; the popover has them all. */
const NAMED_TOOLS = 2

export function UpdateBadge({
  build,
  selfUpdate,
  summary,
  children
}: {
  /** This computer's Overhedge build; null when it is not a fork build. */
  build: number | null
  selfUpdate: boolean
  summary: UpdateBadgeSummary
  children: (close: () => void) => ReactNode
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  if (build === null && summary.tools.length === 0) {
    return null
  }
  const overhedge =
    build === null ? null : t('overhedge.updateNotices.overhedge', 'Overhedge {{build}}', { build })
  const tools = summary.tools.map((tool) => ({
    id: tool.id,
    text: `${tool.name} ${
      tool.versions.length === 1
        ? tool.versions[0]
        : t('overhedge.updateNotices.versions', '({{count}} versions)', {
            count: tool.versions.length
          })
    }`
  }))
  const updates = summary.updates + (selfUpdate ? 1 : 0)
  const label = [
    t('overhedge.updateNotices.badge', 'Versions'),
    overhedge,
    ...tools.map((tool) => tool.text),
    updates > 0
      ? t('overhedge.updateNotices.badgeUpdates', '{{count}} updates available', {
          count: updates,
          defaultValue_one: '{{count}} update available'
        })
      : null,
    summary.attention
      ? t('overhedge.updateNotices.badgeAttention', 'an update needs your attention')
      : null
  ]
    .filter(Boolean)
    .join(', ')
  const more = tools.length - NAMED_TOOLS
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-update-badge=""
          {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
          aria-label={label}
          className="-ms-1 inline-flex h-[18px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-1.5 text-2xs text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-foreground/10"
        >
          <span className="relative inline-flex">
            <Package className="size-3" />
            {updates > 0 || summary.attention ? (
              <span
                aria-hidden
                data-update-dot=""
                className={cn(
                  'pointer-events-none absolute -end-0.5 -top-0.5 size-1.5 rounded-full ring-1 ring-background',
                  summary.attention ? 'bg-status-warning-text' : 'bg-theme-accent'
                )}
              />
            ) : null}
          </span>
          {overhedge ? (
            <span className="tabular-nums @max-[640px]/status-bar:hidden">{overhedge}</span>
          ) : null}
          {tools.slice(0, NAMED_TOOLS).map((tool) => (
            <span
              key={tool.id}
              className="max-w-40 truncate tabular-nums @max-[1024px]/status-bar:hidden"
            >
              {tool.text}
            </span>
          ))}
          {more > 0 ? <span className="@max-[1024px]/status-bar:hidden">+{more}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent
        {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
        tone="panel"
        wheelScroll
        side="top"
        align="end"
        sideOffset={6}
        aria-label={t('overhedge.updateNotices.badge', 'Versions')}
        className="w-[320px] max-w-[calc(100vw-1rem)]"
      >
        <div className="max-h-[min(28rem,var(--radix-popover-content-available-height))] overflow-y-auto py-1.5 scrollbar-sleek">
          {children(() => setOpen(false))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
