// Overhedge: Stats & Usage's top cards, said for what they are: lifetime counters of one host,
// untouched by the overview's period. "Agents spawned" was a count of agent turns (every start of
// work), so it is called that. Slot: StatsPane renders this instead of upstream's three cards.
import { Bot, Clock, GitPullRequest } from 'lucide-react'
import { StatCard } from '../../stats/StatCard'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { StatsSummary } from '../../../../../shared/diagnostics/process-stats-types'

/** StatsPane reads this to keep its own three cards out when ours show. */
export const OVERHEDGE_LIFETIME_CARDS = true

function formatWorkTime(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days > 0) {
    return `${days}d ${hours % 24}h`
  }
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

export function OverhedgeLifetimeCards({
  summary,
  hostName
}: {
  summary: StatsSummary
  /** Null for this computer. */
  hostName: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const host = hostName ?? t('overhedge.stats.computers.this', 'This computer')
  const since = summary.firstEventAt
    ? new Date(summary.firstEventAt).toLocaleDateString(intlLocale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })
    : null
  if (summary.totalAgentsSpawned === 0 && summary.totalPRsCreated === 0) {
    return (
      <div className="flex min-h-[8rem] items-center justify-center rounded-lg border border-dashed border-border/60 bg-card/30 text-sm text-muted-foreground">
        {t('overhedge.stats.lifetime.empty', 'Start your first agent to begin tracking')}
      </div>
    )
  }
  return (
    <div className="space-y-2" data-overhedge-lifetime-cards>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h3 className="text-sm font-semibold text-foreground">
          {t('overhedge.stats.lifetime.title', 'Lifetime on {{host}}', { host })}
        </h3>
        <p className="text-xs text-muted-foreground">
          {since
            ? t(
                'overhedge.stats.lifetime.since',
                'Since {{date}} · not affected by the period below',
                { date: since }
              )
            : t('overhedge.stats.lifetime.notPeriod', 'Not affected by the period below')}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <StatCard
          label={t('overhedge.stats.lifetime.turns', 'Agent turns')}
          value={summary.totalAgentsSpawned.toLocaleString(intlLocale)}
          icon={<Bot className="size-4" />}
        />
        <StatCard
          label={t('overhedge.stats.lifetime.time', 'Agent working time (summed)')}
          value={formatWorkTime(summary.totalAgentTimeMs)}
          icon={<Clock className="size-4" />}
        />
        <StatCard
          label={t('overhedge.stats.lifetime.prs', 'PRs created')}
          value={summary.totalPRsCreated.toLocaleString(intlLocale)}
          icon={<GitPullRequest className="size-4" />}
        />
      </div>
    </div>
  )
}
