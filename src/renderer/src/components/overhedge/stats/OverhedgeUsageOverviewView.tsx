// Overhedge: the Stats & Usage overview, drawn from a UsageRangeView. Presentational; the container
// (OverhedgeUsageOverview.tsx) fetches, and the fixtures render it with synthetic data.
import { RefreshCw } from 'lucide-react'
import { Button } from '../../ui/button'
import { LoadingSpinner } from '../../ui/LoadingSpinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { OverhedgeUsageProviderId } from '../../../../../shared/overhedge-usage/usage-range-contract'
import type { UsageRangeView } from './usage-range-model'
import { usagePeriodDayCount } from './usage-period'
import { UsagePeriodBar, formatUsageDayLabel, type UsagePeriodBarProps } from './UsagePeriodBar'
import {
  UsageDailyBars,
  UsageNotes,
  UsageProviderRows,
  UsageSectionHeading,
  UsageSummaryCards
} from './usage-range-sections'
import { UsageAccountRows, UsageHostRows } from './usage-range-breakdowns'

export type OverhedgeUsageOverviewViewProps = {
  bar: Omit<UsagePeriodBarProps, 'earliestDay'>
  view: UsageRangeView | null
  loading: boolean
  onRefresh?: () => void
  onEnable?: (id: OverhedgeUsageProviderId) => void
}

export function OverhedgeUsageOverviewView({
  bar,
  view,
  loading,
  onRefresh,
  onEnable
}: OverhedgeUsageOverviewViewProps): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const earliestDay = view?.earliestDay ?? null
  const { period } = bar
  const from = period.preset === 'all' ? (earliestDay ?? period.to) : period.from
  const anyEnabled = view?.providers.some((provider) => provider.enabled) ?? false
  const updated = view?.lastUpdatedAt
    ? t('overhedge.stats.updated', 'Updated {{time}}', {
        time: new Date(view.lastUpdatedAt).toLocaleString(intlLocale)
      })
    : null
  return (
    <div className="@container space-y-4" data-testid="overhedge-usage-overview">
      <section className="space-y-4 rounded-lg border border-border/60 bg-card/30 p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">
              {t('overhedge.stats.title', 'Usage Overview')}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {updated ?? t('overhedge.stats.notScanned', 'Not scanned yet')}
              {earliestDay
                ? ` · ${t('overhedge.stats.earliest', 'data from {{date}}', {
                    date: formatUsageDayLabel(earliestDay, intlLocale, true)
                  })}`
                : ''}
            </p>
          </div>
          {onRefresh ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={onRefresh}
                  disabled={loading}
                  aria-label={t('overhedge.stats.refresh', 'Refresh usage')}
                >
                  <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6}>
                {t('overhedge.stats.refreshShort', 'Refresh')}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
        <UsagePeriodBar {...bar} earliestDay={earliestDay} />
        {view === null ? (
          <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoadingSpinner className="size-4" />
            {t('overhedge.stats.loading', 'Reading usage…')}
          </div>
        ) : (
          <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {!anyEnabled ? (
              <div className="rounded-lg border border-dashed border-border/60 bg-card/30 px-4 py-4 text-sm text-muted-foreground">
                {t(
                  'overhedge.stats.noProviders',
                  'No provider is tracking tokens here yet. Enable one below to scan its local agent logs.'
                )}
              </div>
            ) : (
              <>
                <UsageSummaryCards
                  view={view}
                  dayCount={usagePeriodDayCount(period, earliestDay)}
                />
                <UsageNotes view={view} trackedSinceLabel={null} />
                <UsageDailyBars view={view} from={from} to={period.to} />
              </>
            )}
          </div>
        )}
      </section>
      {view ? (
        <OverhedgeUsageBreakdowns
          view={view}
          allComputers={bar.allComputers}
          loading={loading}
          {...(onEnable ? { onEnable } : {})}
        />
      ) : null}
    </div>
  )
}

/** Providers, computers (All my computers) and Claude accounts: the part under the overview box. */
export function OverhedgeUsageBreakdowns({
  view,
  allComputers,
  loading = false,
  onEnable
}: {
  view: UsageRangeView
  allComputers: boolean
  loading?: boolean
  onEnable?: (id: OverhedgeUsageProviderId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const trackedSinceLabel = view.accountsTrackedSince
    ? t('overhedge.stats.accounts.since', 'recorded since {{date}}', {
        date: new Date(view.accountsTrackedSince).toLocaleDateString(intlLocale, {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })
      })
    : null
  return (
    <div className={`@container space-y-4 ${loading ? 'opacity-60' : ''}`}>
      <section className="space-y-2">
        <UsageSectionHeading title={t('overhedge.stats.providers', 'Providers')} />
        <UsageProviderRows view={view} {...(onEnable ? { onEnable } : {})} />
      </section>
      {allComputers ? <UsageHostRows view={view} /> : null}
      <UsageAccountRows
        view={view}
        allComputers={allComputers}
        trackedSinceLabel={trackedSinceLabel}
      />
    </div>
  )
}
