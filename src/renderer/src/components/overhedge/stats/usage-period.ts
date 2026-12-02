// Overhedge: the period the Stats & Usage overview covers (presets or a custom from/to) and the
// words that say it. Pure; see usage-period.test.ts.
import {
  countUsageDays,
  formatUsageDay,
  isUsageDay,
  shiftUsageDay
} from '../../../../../shared/overhedge-usage/usage-range-contract'

export type UsagePeriodPreset = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom'

export type UsagePeriodSelection = {
  preset: UsagePeriodPreset
  /** Used by `custom` only. */
  customFrom: string | null
  customTo: string | null
}

export type UsagePeriod = {
  preset: UsagePeriodPreset
  from: string
  to: string
}

/** "All time" asks from this day; the answer's earliest data day is what the caption shows. */
export const ALL_TIME_FROM = '2000-01-01'

export const DEFAULT_USAGE_PERIOD: UsagePeriodSelection = {
  preset: '30d',
  customFrom: null,
  customTo: null
}

const PRESET_DAYS: Partial<Record<UsagePeriodPreset, number>> = {
  today: 1,
  '7d': 7,
  '30d': 30,
  '90d': 90
}

export function todayUsageDay(now: Date = new Date()): string {
  return formatUsageDay(now)
}

/** Both ends included; a custom range is put in order and never runs past today. */
export function resolveUsagePeriod(selection: UsagePeriodSelection, today: string): UsagePeriod {
  if (selection.preset === 'all') {
    return { preset: 'all', from: ALL_TIME_FROM, to: today }
  }
  if (selection.preset === 'custom') {
    const from =
      selection.customFrom && isUsageDay(selection.customFrom) ? selection.customFrom : null
    const to = selection.customTo && isUsageDay(selection.customTo) ? selection.customTo : null
    if (from || to) {
      const start = from ?? to ?? today
      const end = to ?? today
      const [low, high] = start <= end ? [start, end] : [end, start]
      return { preset: 'custom', from: low > today ? today : low, to: high > today ? today : high }
    }
  }
  const days = PRESET_DAYS[selection.preset] ?? 30
  return {
    preset: selection.preset === 'custom' ? '30d' : selection.preset,
    from: shiftUsageDay(today, -(days - 1)),
    to: today
  }
}

export type UsagePeriodWords = {
  presetLabel(preset: UsagePeriodPreset): string
  formatDay(day: string): string
}

/** "Last 30 days (Nov 3 – Dec 2)"; "All time (since Aug 19)"; "Dec 2" for one custom day. */
export function describeUsagePeriod(
  period: UsagePeriod,
  earliestDay: string | null,
  words: UsagePeriodWords
): string {
  if (period.preset === 'all') {
    return earliestDay
      ? `${words.presetLabel('all')} (${words.formatDay(earliestDay)} – ${words.formatDay(period.to)})`
      : words.presetLabel('all')
  }
  if (period.from === period.to) {
    return period.preset === 'today'
      ? `${words.presetLabel('today')} (${words.formatDay(period.to)})`
      : words.formatDay(period.to)
  }
  const span = `${words.formatDay(period.from)} – ${words.formatDay(period.to)}`
  return period.preset === 'custom' ? span : `${words.presetLabel(period.preset)} (${span})`
}

export function usagePeriodDayCount(period: UsagePeriod, earliestDay: string | null): number {
  const from = period.preset === 'all' ? (earliestDay ?? period.to) : period.from
  return countUsageDays(from, period.to)
}
