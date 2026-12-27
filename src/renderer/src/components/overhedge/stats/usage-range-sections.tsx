// Overhedge: the parts of the Stats & Usage overview: summary cards, the period's daily bars,
// providers, computers and Claude accounts. Presentational only; data comes from usage-range-model.
import { AlertCircle, Coins, DatabaseZap, CalendarDays, Sparkles } from 'lucide-react'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { formatUsageCost } from '../../stats/usage-overview-model'
import { formatTokens } from '../../stats/usage-formatters'
import { shiftUsageDay } from '../../../../../shared/overhedge-usage/usage-range-contract'
import type { OverhedgeUsageProviderId } from '../../../../../shared/overhedge-usage/usage-range-contract'
import { formatShare, type UsageRangeView } from './usage-range-model'
import { formatUsageDayLabel } from './UsagePeriodBar'

export const COST_DISCLAIMER = 'API list-price equivalent, not your subscription bill'

export function providerName(id: OverhedgeUsageProviderId): string {
  return id === 'claude'
    ? 'Claude'
    : id === 'codex'
      ? 'Codex'
      : id === 'opencode'
        ? 'OpenCode'
        : 'Muse'
}

function SummaryCard(props: {
  icon: React.ReactNode
  label: string
  value: string
  hint?: string
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-lg border border-border/50 bg-card/60 px-4 py-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground">
        {props.icon}
      </div>
      <div className="min-w-0">
        <p className="break-words text-lg font-semibold leading-tight text-foreground">
          {props.value}
        </p>
        <p className="text-xs text-muted-foreground">{props.label}</p>
        {props.hint ? (
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground/80">{props.hint}</p>
        ) : null}
      </div>
    </div>
  )
}

export function UsageSummaryCards({
  view,
  dayCount
}: {
  view: UsageRangeView
  dayCount: number
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  return (
    <div className="grid gap-3 @md:grid-cols-2 @4xl:grid-cols-4">
      <SummaryCard
        icon={<Sparkles className="size-4" />}
        label={t('overhedge.stats.cards.tokens', 'Total tokens')}
        value={formatTokens(view.totalTokens, intlLocale)}
        hint={t('overhedge.stats.cards.sessions', '{{value}} sessions', {
          value: view.sessions.toLocaleString(intlLocale)
        })}
      />
      <SummaryCard
        icon={<Coins className="size-4" />}
        label={t('overhedge.stats.cards.cost', 'Est. cost')}
        value={formatUsageCost(view.estimatedCostUsd)}
        hint={t(
          'overhedge.stats.cards.costHint',
          'API list-price equivalent, not your subscription bill'
        )}
      />
      <SummaryCard
        icon={<CalendarDays className="size-4" />}
        label={t('overhedge.stats.cards.activeDays', 'Active days')}
        value={t('overhedge.stats.cards.activeDaysValue', '{{active}} of {{days}}', {
          active: view.activeDays.toLocaleString(intlLocale),
          days: dayCount.toLocaleString(intlLocale)
        })}
      />
      <SummaryCard
        icon={<DatabaseZap className="size-4" />}
        label={t('overhedge.stats.cards.cacheReads', 'Read from cache')}
        value={formatShare(view.cacheReadShare)}
        hint={t(
          'overhedge.stats.cards.cacheReadsHint',
          'of all input tokens (new, cache reads, cache writes)'
        )}
      />
    </div>
  )
}

export function UsageNotes({
  view,
  trackedSinceLabel
}: {
  view: UsageRangeView
  trackedSinceLabel: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const lines: string[] = []
  if (view.unpriced.length > 0) {
    const shown = view.unpriced
      .slice(0, 4)
      .map((item) => `${item.model} (${formatTokens(item.tokens, intlLocale)})`)
      .join(', ')
    const more = view.unpriced.length > 4 ? ` +${view.unpriced.length - 4}` : ''
    lines.push(
      t('overhedge.stats.notes.unpriced', 'No price, not in the cost: {{models}}', {
        models: shown + more
      })
    )
  }
  if (view.providers.some((provider) => provider.id === 'muse' && provider.totalTokens > 0)) {
    lines.push(
      t('overhedge.stats.notes.muse', 'Muse has no prices; its tokens are not in the cost.')
    )
  }
  if (trackedSinceLabel) {
    lines.push(trackedSinceLabel)
  }
  if (lines.length === 0) {
    return null
  }
  return (
    <ul className="space-y-0.5 text-xs text-muted-foreground" data-overhedge-usage-notes>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

const MAX_DAILY_BARS = 92

/** The period's days (weeks when longer than 92 days), oldest first. */
export function usageBars(
  daily: ReadonlyMap<string, number>,
  from: string,
  to: string
): { day: string; tokens: number }[] {
  const days: string[] = []
  for (let day = from; day <= to && days.length < 4000; day = shiftUsageDay(day, 1)) {
    days.push(day)
  }
  const step = days.length > MAX_DAILY_BARS ? 7 : 1
  const bars: { day: string; tokens: number }[] = []
  for (let index = 0; index < days.length; index += step) {
    const chunk = days.slice(index, index + step)
    bars.push({ day: chunk[0], tokens: chunk.reduce((sum, day) => sum + (daily.get(day) ?? 0), 0) })
  }
  return bars
}

export function UsageDailyBars({
  view,
  from,
  to
}: {
  view: UsageRangeView
  from: string
  to: string
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const bars = usageBars(view.daily, from, to)
  const weekly = bars.length > 1 && shiftUsageDay(bars[0].day, 7) === bars[1].day
  const max = Math.max(1, ...bars.map((bar) => bar.tokens))
  return (
    <section className="rounded-lg border border-border/60 bg-card/40 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-foreground">
          {weekly
            ? t('overhedge.stats.daily.weekly', 'Tokens per week')
            : t('overhedge.stats.daily.daily', 'Tokens per day')}
        </h4>
      </div>
      <div
        className="flex h-20 items-end gap-px"
        role="img"
        aria-label={t('overhedge.stats.daily.label', 'Token activity in this period')}
      >
        {bars.map((bar) => (
          <div
            key={bar.day}
            className="min-w-0 flex-1 rounded-t-[2px] bg-foreground/60"
            style={{
              height: `${bar.tokens > 0 ? Math.max(4, (bar.tokens / max) * 100) : 1}%`,
              opacity: bar.tokens > 0 ? 1 : 0.25
            }}
            title={`${bar.day}: ${bar.tokens.toLocaleString(intlLocale)}`}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{formatUsageDayLabel(from, intlLocale)}</span>
        <span>{formatUsageDayLabel(to, intlLocale)}</span>
      </div>
    </section>
  )
}

function ShareBar({ share }: { share: number }): React.JSX.Element {
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full bg-foreground/70"
        style={{ width: `${share > 0 ? Math.max(share * 100, 2) : 0}%` }}
      />
    </div>
  )
}

export function UsageProviderRows({
  view,
  onEnable
}: {
  view: UsageRangeView
  onEnable?: (id: OverhedgeUsageProviderId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  return (
    <div className="grid gap-3 @3xl:grid-cols-2">
      {view.providers.map((provider) => (
        <div key={provider.id} className="rounded-lg border border-border/60 bg-card/40 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h5 className="text-sm font-semibold text-foreground">
                  {providerName(provider.id)}
                </h5>
                <Badge variant={provider.enabled ? 'secondary' : 'outline'}>
                  {provider.unsupported
                    ? t('overhedge.stats.provider.unsupported', 'Not readable')
                    : provider.isScanning
                      ? t('overhedge.stats.provider.scanning', 'Scanning')
                      : provider.enabled
                        ? t('overhedge.stats.provider.on', 'On')
                        : t('overhedge.stats.provider.off', 'Off')}
                </Badge>
              </div>
              {provider.topModel || provider.topProject ? (
                <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs text-muted-foreground">
                  {provider.topModel ? (
                    <>
                      <dt>{t('overhedge.stats.provider.topModel', 'Top model')}</dt>
                      <dd className="truncate text-foreground/80">{provider.topModel}</dd>
                    </>
                  ) : null}
                  {provider.topProject ? (
                    <>
                      <dt>{t('overhedge.stats.provider.topProject', 'Top project')}</dt>
                      <dd className="truncate text-foreground/80">{provider.topProject}</dd>
                    </>
                  ) : null}
                </dl>
              ) : null}
            </div>
            {!provider.enabled && onEnable ? (
              <Button variant="outline" size="xs" onClick={() => onEnable(provider.id)}>
                {t('overhedge.stats.provider.enable', 'Enable')}
              </Button>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{formatTokens(provider.totalTokens, intlLocale)}</span>
            <span>
              {t('overhedge.stats.provider.sessions', '{{value}} sessions', {
                value: provider.sessions.toLocaleString(intlLocale)
              })}
            </span>
            <span>{formatUsageCost(provider.estimatedCostUsd)}</span>
          </div>
          <ShareBar share={view.totalTokens > 0 ? provider.totalTokens / view.totalTokens : 0} />
        </div>
      ))}
    </div>
  )
}

export function UsageSectionHeading(props: {
  title: string
  detail?: string
  tip?: string
}): React.JSX.Element {
  return (
    <div className="flex items-baseline gap-2">
      <h4 className="text-sm font-semibold text-foreground">{props.title}</h4>
      {props.detail ? (
        <span className="truncate text-xs text-muted-foreground">{props.detail}</span>
      ) : null}
      {props.tip ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertCircle className="size-3 shrink-0 text-muted-foreground" aria-label={props.tip} />
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-72">
            {props.tip}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}
