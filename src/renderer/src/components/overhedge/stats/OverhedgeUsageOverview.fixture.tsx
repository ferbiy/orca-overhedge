// Overhedge: the Stats & Usage overview states (loading, one host, all computers with one offline,
// Claude accounts with Unattributed, a custom range) at a narrow and a wide Settings width, plus the
// lifetime cards. Synthetic hosts, numbers and accounts only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  OverhedgeUsageBreakdowns,
  OverhedgeUsageOverviewView,
  type OverhedgeUsageOverviewViewProps
} from './OverhedgeUsageOverviewView'
import { OverhedgeLifetimeCards } from './OverhedgeLifetimeCards'
import { buildUsageRangeView } from './usage-range-model'
import { resolveUsagePeriod, type UsagePeriodSelection } from './usage-period'
import { sampleAccount, sampleRangeResult } from './usage-range-sample.test-fixture'

const TODAY = '2026-12-02'
const NARROW = 460
// Screenshots are captured at most 1280 CSS px wide; the Settings page is ~1400 at its widest.
const WIDE = 1280

function bar(
  selection: UsagePeriodSelection,
  overrides: Partial<OverhedgeUsageOverviewViewProps['bar']> = {}
): OverhedgeUsageOverviewViewProps['bar'] {
  return {
    selection,
    period: resolveUsagePeriod(selection, TODAY),
    scope: 'orca',
    allComputers: false,
    hostName: 'orca-ide',
    computerCount: 3,
    today: TODAY,
    onSelection: () => {},
    onScope: () => {},
    onAllComputers: () => {},
    ...overrides
  }
}

const LAST_30: UsagePeriodSelection = { preset: '30d', customFrom: null, customTo: null }
const CUSTOM: UsagePeriodSelection = {
  preset: 'custom',
  customFrom: '2026-11-10',
  customTo: '2026-11-23'
}

const ACCOUNTS = [
  sampleAccount('managed', 'work@example.com', 9_400_000_000, 131, 3_870),
  sampleAccount(
    'managed',
    'a-very-long-research-account-name@example.com',
    4_100_000_000,
    58,
    1_690
  ),
  sampleAccount('system', 'System default', 900_000_000, 12, 371),
  sampleAccount('unattributed', null, 1_400_000_000, 24, 592)
]

const server = sampleRangeResult({
  hostId: 'rt-server',
  unpricedCodexModel: 'codex-auto-review',
  accounts: ACCOUNTS
})
const mac = sampleRangeResult({
  hostId: 'rt-mac',
  claudePerDay: 60_000_000,
  codexPerDay: 9_000_000,
  claudeCostPerDay: 24,
  codexCostPerDay: 4,
  topProject: 'orca-overhedge',
  accounts: [
    sampleAccount('managed', 'work@example.com', 1_300_000_000, 40, 520),
    sampleAccount('unattributed', null, 200_000_000, 9, 80)
  ]
})

const oneHost = buildUsageRangeView([{ key: 'srv', name: 'orca-ide', state: 'ok', result: server }])
const noAccounts = buildUsageRangeView([
  { key: 'srv', name: 'orca-ide', state: 'ok', result: { ...server, accounts: null } }
])
const allHosts = buildUsageRangeView([
  { key: 'local', name: 'This computer', state: 'ok', result: mac },
  { key: 'environment:srv', name: 'orca-ide', state: 'ok', result: server },
  { key: 'environment:ssh', name: 'orca-ide (SSH)', state: 'ok', result: server },
  { key: 'environment:lap', name: 'travel-laptop', state: 'offline' }
])
const custom = buildUsageRangeView([
  {
    key: 'srv',
    name: 'orca-ide',
    state: 'ok',
    result: sampleRangeResult({
      hostId: 'rt-server',
      to: '2026-11-23',
      days: 14,
      accounts: ACCOUNTS
    })
  }
])

function both(props: OverhedgeUsageOverviewViewProps) {
  const render = () => <OverhedgeUsageOverviewView {...props} />
  return {
    narrow: defineFixture({ width: NARROW, render }),
    wide: defineFixture({ width: WIDE, render })
  }
}

const loading = both({ bar: bar(LAST_30), view: null, loading: true, onRefresh: () => {} })
export const loadingNarrow = loading.narrow
export const loadingWide = loading.wide

const single = both({ bar: bar(LAST_30), view: noAccounts, loading: false, onRefresh: () => {} })
export const oneHostNarrow = single.narrow
export const oneHostWide = single.wide

const everywhere = both({
  bar: bar(LAST_30, { allComputers: true }),
  view: allHosts,
  loading: false,
  onRefresh: () => {}
})
export const allComputersOneOfflineNarrow = everywhere.narrow
export const allComputersOneOfflineWide = everywhere.wide

const accounts = both({ bar: bar(LAST_30), view: oneHost, loading: false, onRefresh: () => {} })
export const accountsWithUnattributedNarrow = accounts.narrow
export const accountsWithUnattributedWide = accounts.wide

const customRange = both({
  bar: bar(CUSTOM, { scope: 'all' }),
  view: custom,
  loading: false,
  onRefresh: () => {}
})
export const customRangeNarrow = customRange.narrow
export const customRangeWide = customRange.wide

// The parts under the overview box, which the full-page shots cut off at the capture height.
function breakdowns(view: typeof oneHost, allComputers: boolean) {
  const render = () => <OverhedgeUsageBreakdowns view={view} allComputers={allComputers} />
  return {
    narrow: defineFixture({ width: NARROW, render }),
    wide: defineFixture({ width: WIDE, render })
  }
}
const everywhereParts = breakdowns(allHosts, true)
export const allComputersPartsNarrow = everywhereParts.narrow
export const allComputersPartsWide = everywhereParts.wide
const accountParts = breakdowns(oneHost, false)
export const accountsPartsNarrow = accountParts.narrow
export const accountsPartsWide = accountParts.wide

const SUMMARY = {
  totalAgentsSpawned: 21_864,
  totalPRsCreated: 171,
  totalAgentTimeMs: 110 * 86_400_000 + 7 * 3_600_000,
  firstEventAt: Date.parse('2026-07-28T10:00:00Z')
}
export const lifetimeCardsNarrow = defineFixture({
  width: NARROW,
  render: () => <OverhedgeLifetimeCards summary={SUMMARY} hostName="orca-ide" />
})
export const lifetimeCardsWide = defineFixture({
  width: WIDE,
  render: () => <OverhedgeLifetimeCards summary={SUMMARY} hostName={null} />
})
