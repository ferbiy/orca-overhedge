import { describe, expect, it } from 'vitest'
import {
  ALL_TIME_FROM,
  describeUsagePeriod,
  resolveUsagePeriod,
  usagePeriodDayCount
} from './usage-period'

const TODAY = '2026-12-02'
const sel = (
  preset: Parameters<typeof resolveUsagePeriod>[0]['preset'],
  from: string | null = null,
  to: string | null = null
) => ({
  preset,
  customFrom: from,
  customTo: to
})
const words = {
  presetLabel: (preset: string) =>
    ({ today: 'Today', '30d': 'Last 30 days', all: 'All time' })[preset] ?? preset,
  formatDay: (day: string) => day.slice(5)
}

describe('resolveUsagePeriod', () => {
  it('counts presets back from today, today included', () => {
    expect(resolveUsagePeriod(sel('today'), TODAY)).toEqual({
      preset: 'today',
      from: TODAY,
      to: TODAY
    })
    expect(resolveUsagePeriod(sel('7d'), TODAY)).toMatchObject({ from: '2026-11-26', to: TODAY })
    expect(resolveUsagePeriod(sel('30d'), TODAY)).toMatchObject({ from: '2026-11-03', to: TODAY })
    expect(resolveUsagePeriod(sel('90d'), TODAY)).toMatchObject({ from: '2026-09-04' })
    expect(resolveUsagePeriod(sel('all'), TODAY)).toEqual({
      preset: 'all',
      from: ALL_TIME_FROM,
      to: TODAY
    })
  })

  it('orders a custom range, keeps it before tomorrow and falls back without days', () => {
    expect(resolveUsagePeriod(sel('custom', '2026-11-20', '2026-11-10'), TODAY)).toEqual({
      preset: 'custom',
      from: '2026-11-10',
      to: '2026-11-20'
    })
    expect(resolveUsagePeriod(sel('custom', '2026-11-20', '2027-01-01'), TODAY)).toMatchObject({
      to: TODAY
    })
    expect(resolveUsagePeriod(sel('custom', '2026-11-20', null), TODAY)).toMatchObject({
      from: '2026-11-20',
      to: TODAY
    })
    expect(resolveUsagePeriod(sel('custom', 'bad', null), TODAY)).toMatchObject({ preset: '30d' })
  })
})

describe('describeUsagePeriod', () => {
  it('names the preset and the dates it covers', () => {
    expect(describeUsagePeriod(resolveUsagePeriod(sel('30d'), TODAY), null, words)).toBe(
      'Last 30 days (11-03 – 12-02)'
    )
    expect(describeUsagePeriod(resolveUsagePeriod(sel('today'), TODAY), null, words)).toBe(
      'Today (12-02)'
    )
    expect(describeUsagePeriod(resolveUsagePeriod(sel('all'), TODAY), '2026-08-19', words)).toBe(
      'All time (08-19 – 12-02)'
    )
    expect(
      describeUsagePeriod(
        resolveUsagePeriod(sel('custom', '2026-11-01', '2026-11-15'), TODAY),
        null,
        words
      )
    ).toBe('11-01 – 11-15')
  })

  it('counts the days shown, from the earliest data for All time', () => {
    expect(usagePeriodDayCount(resolveUsagePeriod(sel('30d'), TODAY), null)).toBe(30)
    expect(usagePeriodDayCount(resolveUsagePeriod(sel('all'), TODAY), '2026-12-01')).toBe(2)
  })
})
