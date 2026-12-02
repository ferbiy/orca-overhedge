// Overhedge: the Stats & Usage period & coverage bar: period presets or a custom from/to, which
// sessions count (Orca workspaces or every folder), which computers, and one caption that says all
// three. See OVERHEDGE.md, "Stats & Usage: period, all computers, accounts".
import { useState } from 'react'
import { CalendarDays, Check, ChevronDown, Monitor, Network } from 'lucide-react'
import { Button } from '../../ui/button'
import { MonthCalendar } from '../../ui/month-calendar'
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '../../ui/dropdown-menu'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import type { OverhedgeUsageScope } from '../../../../../shared/overhedge-usage/usage-range-contract'
import { formatUsageDay } from '../../../../../shared/overhedge-usage/usage-range-contract'
import {
  describeUsagePeriod,
  type UsagePeriod,
  type UsagePeriodPreset,
  type UsagePeriodSelection
} from './usage-period'

const PRESETS: readonly UsagePeriodPreset[] = ['today', '7d', '30d', '90d', 'all', 'custom']

export function usagePresetLabel(preset: UsagePeriodPreset, t: Translate): string {
  switch (preset) {
    case 'today':
      return t('overhedge.stats.period.today', 'Today')
    case '7d':
      return t('overhedge.stats.period.7d', 'Last 7 days')
    case '30d':
      return t('overhedge.stats.period.30d', 'Last 30 days')
    case '90d':
      return t('overhedge.stats.period.90d', 'Last 90 days')
    case 'all':
      return t('overhedge.stats.period.all', 'All time')
    default:
      return t('overhedge.stats.period.custom', 'Custom')
  }
}

function presetChip(preset: UsagePeriodPreset, t: Translate): string {
  switch (preset) {
    case 'today':
      return t('overhedge.stats.period.chipToday', 'Today')
    case '7d':
      return t('overhedge.stats.period.chip7d', '7d')
    case '30d':
      return t('overhedge.stats.period.chip30d', '30d')
    case '90d':
      return t('overhedge.stats.period.chip90d', '90d')
    case 'all':
      return t('overhedge.stats.period.chipAll', 'All')
    default:
      return t('overhedge.stats.period.chipCustom', 'Custom')
  }
}

export function formatUsageDayLabel(day: string, intlLocale: string, withYear = false): string {
  const date = new Date(`${day}T00:00:00`)
  if (Number.isNaN(date.getTime())) {
    return day
  }
  return date.toLocaleDateString(intlLocale, {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {})
  })
}

function DayPicker({
  label,
  day,
  min,
  max,
  onPick
}: {
  label: string
  day: string
  min?: string
  max: string
  onPick: (day: string) => void
}): React.JSX.Element {
  const intlLocale = useIntlLocale()
  const [open, setOpen] = useState(false)
  const toDate = (value: string): Date => new Date(`${value}T00:00:00`)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="xs" className="gap-1.5 font-normal">
          <CalendarDays className="size-3 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">{label}</span>
          <span className="text-foreground">{formatUsageDayLabel(day, intlLocale, true)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <MonthCalendar
          selected={toDate(day)}
          today={toDate(max)}
          max={toDate(max)}
          {...(min ? { min: toDate(min) } : {})}
          onSelect={(picked) => {
            onPick(formatUsageDay(picked))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

export type UsagePeriodBarProps = {
  selection: UsagePeriodSelection
  period: UsagePeriod
  scope: OverhedgeUsageScope
  allComputers: boolean
  /** The host the Settings page shows: "This computer" or a server's name. */
  hostName: string
  /** How many computers "All my computers" asks; the option hides when there is only this one. */
  computerCount: number
  earliestDay: string | null
  today: string
  onSelection: (selection: UsagePeriodSelection) => void
  onScope: (scope: OverhedgeUsageScope) => void
  onAllComputers: (allComputers: boolean) => void
}

export function UsagePeriodBar(props: UsagePeriodBarProps): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const { selection, period, scope, allComputers } = props
  const scopeLabel =
    scope === 'orca'
      ? t('overhedge.stats.scope.orca', 'Orca workspaces only')
      : t('overhedge.stats.scope.all', 'All folders')
  const computersLabel = allComputers
    ? t('overhedge.stats.computers.all', 'All my computers')
    : props.hostName
  const caption = [
    describeUsagePeriod(period, props.earliestDay, {
      presetLabel: (preset) => usagePresetLabel(preset, t),
      formatDay: (day) => formatUsageDayLabel(day, intlLocale, true)
    }),
    scopeLabel,
    computersLabel
  ].join(' · ')
  return (
    <div className="space-y-2" data-overhedge-usage-period>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          value={selection.preset}
          onValueChange={(value) => {
            const preset = PRESETS.find((candidate) => candidate === value)
            if (preset) {
              props.onSelection({
                preset,
                customFrom: selection.customFrom ?? period.from,
                customTo: selection.customTo ?? period.to
              })
            }
          }}
          variant="outline"
          size="sm"
          className="h-7"
          aria-label={t('overhedge.stats.period.label', 'Period')}
        >
          {PRESETS.map((preset) => (
            <ToggleGroupItem
              key={preset}
              value={preset}
              title={usagePresetLabel(preset, t)}
              className="h-7 px-2 text-xs data-[state=on]:bg-foreground/10 data-[state=on]:font-semibold data-[state=on]:text-foreground"
            >
              {presetChip(preset, t)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {selection.preset === 'custom' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <DayPicker
              label={t('overhedge.stats.period.from', 'From')}
              day={period.from}
              max={period.to}
              onPick={(from) =>
                props.onSelection({ ...selection, customFrom: from, customTo: period.to })
              }
            />
            <DayPicker
              label={t('overhedge.stats.period.to', 'To')}
              day={period.to}
              min={period.from}
              max={props.today}
              onPick={(to) =>
                props.onSelection({ ...selection, customFrom: period.from, customTo: to })
              }
            />
          </div>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="xs" className="gap-1 font-normal">
                {scopeLabel}
                <ChevronDown className="size-3 text-muted-foreground" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {(['orca', 'all'] as const).map((value) => (
                <DropdownMenuItem key={value} onSelect={() => props.onScope(value)}>
                  <div className="min-w-0">
                    <div>
                      {value === 'orca'
                        ? t('overhedge.stats.scope.orca', 'Orca workspaces only')
                        : t('overhedge.stats.scope.all', 'All folders')}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {value === 'orca'
                        ? t(
                            'overhedge.stats.scope.orcaHint',
                            'Sessions run inside an Orca workspace'
                          )
                        : t('overhedge.stats.scope.allHint', 'Every session found on the computer')}
                    </div>
                  </div>
                  <Check
                    className={`ml-auto size-3.5 ${scope === value ? 'opacity-100' : 'opacity-0'}`}
                    aria-hidden
                  />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {props.computerCount > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="xs" className="max-w-56 gap-1 font-normal">
                  {allComputers ? (
                    <Network className="size-3 text-muted-foreground" aria-hidden />
                  ) : (
                    <Monitor className="size-3 text-muted-foreground" aria-hidden />
                  )}
                  <span className="truncate">{computersLabel}</span>
                  <ChevronDown className="size-3 text-muted-foreground" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onSelect={() => props.onAllComputers(false)}>
                  <Monitor className="size-3.5 text-muted-foreground" aria-hidden />
                  <span className="truncate">{props.hostName}</span>
                  <Check
                    className={`ml-auto size-3.5 ${allComputers ? 'opacity-0' : 'opacity-100'}`}
                    aria-hidden
                  />
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => props.onAllComputers(true)}>
                  <Network className="size-3.5 text-muted-foreground" aria-hidden />
                  <span>
                    {t('overhedge.stats.computers.allCount', 'All my computers ({{count}})', {
                      count: props.computerCount
                    })}
                  </span>
                  <Check
                    className={`ml-auto size-3.5 ${allComputers ? 'opacity-100' : 'opacity-0'}`}
                    aria-hidden
                  />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      <p className="px-0.5 text-xs text-muted-foreground" data-overhedge-usage-caption>
        {caption}
      </p>
    </div>
  )
}
