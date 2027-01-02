// Overhedge: the "Computers" and "Claude accounts" parts of the Stats & Usage overview.
import { Badge } from '../../ui/badge'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { formatCost, formatTokens } from '../../stats/usage-formatters'
import type { UsageRangeNotCounted, UsageRangeView } from './usage-range-model'
import { UsageSectionHeading } from './usage-range-sections'
import { boundHostList } from '../../host-picker/bounded-host-list'
import { HostListOverflowNote } from '../../host-picker/HostListOverflowNote'

function shareWidth(part: number, whole: number): string {
  return `${whole > 0 && part > 0 ? Math.max((part / whole) * 100, 2) : 0}%`
}

function notCountedReason(item: UsageRangeNotCounted, t: Translate): string {
  switch (item.reason) {
    case 'loading':
      return t('overhedge.stats.hosts.loading', 'still answering')
    case 'offline':
      return t('overhedge.stats.hosts.offline', 'not reachable')
    case 'too-old':
      return t('overhedge.stats.hosts.tooOld', 'runs an older Orca')
    case 'duplicate':
      return t('overhedge.stats.hosts.duplicate', 'same computer as {{name}}', {
        name: item.sameAs ?? ''
      })
    case 'error':
      return t('overhedge.stats.hosts.error', 'could not read its usage')
  }
}

export function UsageHostRows({ view }: { view: UsageRangeView }): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  // Paired servers are few, but the list is still bounded like every host list.
  const bounded = boundHostList(view.hosts.map((row) => ({ ...row, id: row.key, label: row.name })))
  return (
    <section className="space-y-2" data-overhedge-usage-hosts>
      <UsageSectionHeading
        title={t('overhedge.stats.hosts.title', 'Computers')}
        detail={t('overhedge.stats.hosts.counted', '{{value}} counted', {
          value: view.hosts.length
        })}
        tip={t(
          'overhedge.stats.hosts.tip',
          'Each computer counts the agent logs on its own disk. A computer reached twice (for example over SSH and as a paired server) is counted once.'
        )}
      />
      <div className="divide-y divide-border/50 rounded-lg border border-border/60 bg-card/40">
        {bounded.shown.map((host) => (
          <div key={host.key} className="px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-sm">
              <span className="min-w-0 truncate font-medium text-foreground">{host.name}</span>
              <span className="ml-auto flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                {host.isScanning ? (
                  <Badge variant="outline">
                    {t('overhedge.stats.provider.scanning', 'Scanning')}
                  </Badge>
                ) : null}
                <span>{formatTokens(host.totalTokens, intlLocale)}</span>
                <span className="w-16 text-right">
                  {formatCost(host.estimatedCostUsd, intlLocale)}
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground/60"
                style={{ width: shareWidth(host.totalTokens, view.totalTokens) }}
              />
            </div>
          </div>
        ))}
        <HostListOverflowNote hiddenCount={bounded.hiddenCount} />
        {view.notCounted.length > 0 ? (
          <div className="px-3 py-2 text-xs text-muted-foreground" data-overhedge-usage-not-counted>
            <span className="font-medium text-foreground/80">
              {t('overhedge.stats.hosts.notCounted', 'Not counted:')}
            </span>{' '}
            {view.notCounted
              .map((item) => `${item.name} (${notCountedReason(item, t)})`)
              .join(', ')}
          </div>
        ) : null}
      </div>
    </section>
  )
}

export function UsageAccountRows({
  view,
  allComputers,
  trackedSinceLabel
}: {
  view: UsageRangeView
  allComputers: boolean
  trackedSinceLabel: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const rows = view.accounts
  if (!rows || rows.length === 0) {
    return null
  }
  const total = rows.reduce((sum, row) => sum + row.totalTokens, 0)
  return (
    <section className="space-y-2" data-overhedge-usage-accounts>
      <UsageSectionHeading
        title={t('overhedge.stats.accounts.title', 'Claude accounts')}
        detail={trackedSinceLabel ?? undefined}
        tip={t(
          'overhedge.stats.accounts.tip',
          'Claude logs do not say which account ran them, so Orca records the account when a Claude session runs. A session counts whole under the account it last ran on. Usage Orca did not see (before recording began, or outside Orca) is Unattributed.'
        )}
      />
      <div className="divide-y divide-border/50 rounded-lg border border-border/60 bg-card/40">
        {rows.map((row) => {
          const label =
            row.kind === 'unattributed'
              ? t('overhedge.stats.accounts.unattributed', 'Unattributed')
              : row.kind === 'system'
                ? t('overhedge.stats.accounts.system', 'System default')
                : (row.label ?? t('overhedge.stats.accounts.removed', 'Removed account'))
          return (
            <div key={row.key} className="px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-sm">
                <div className="min-w-0">
                  <div
                    className={`truncate ${row.kind === 'unattributed' ? 'text-muted-foreground' : 'font-medium text-foreground'}`}
                  >
                    {label}
                  </div>
                  {row.kind === 'unattributed' ? (
                    <div className="text-xs text-muted-foreground">
                      {t(
                        'overhedge.stats.accounts.unattributedHint',
                        'Before account recording began, or run outside Orca'
                      )}
                    </div>
                  ) : allComputers || row.kind === 'other' ? (
                    <div className="truncate text-xs text-muted-foreground">
                      {row.kind === 'other'
                        ? t('overhedge.stats.accounts.otherFolder', 'Another Claude folder')
                        : row.hostNames.join(', ')}
                    </div>
                  ) : null}
                </div>
                <span className="ml-auto flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    {t('overhedge.stats.provider.sessions', '{{value}} sessions', {
                      value: row.sessions.toLocaleString(intlLocale)
                    })}
                  </span>
                  <span>{formatTokens(row.totalTokens, intlLocale)}</span>
                  <span className="w-16 text-right">
                    {formatCost(row.estimatedCostUsd, intlLocale)}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${row.kind === 'unattributed' ? 'bg-muted-foreground/40' : 'bg-foreground/60'}`}
                  style={{ width: shareWidth(row.totalTokens, total) }}
                />
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'overhedge.stats.accounts.footnote',
          'Account rows count whole sessions that ended in this period, so a long session can include usage from before it.'
        )}
      </p>
    </section>
  )
}
