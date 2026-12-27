// Overhedge: what the Stats & Usage overview is set to show (period, scope, all computers). Kept for
// the window's life so leaving Settings and coming back keeps the choice.
import { create } from 'zustand'
import type { OverhedgeUsageScope } from '../../../../../shared/overhedge-usage/usage-range-contract'
import { DEFAULT_USAGE_PERIOD, type UsagePeriodSelection } from './usage-period'

type UsageViewState = {
  selection: UsagePeriodSelection
  scope: OverhedgeUsageScope
  allComputers: boolean
  setSelection: (selection: UsagePeriodSelection) => void
  setScope: (scope: OverhedgeUsageScope) => void
  setAllComputers: (allComputers: boolean) => void
}

export const useOverhedgeUsageView = create<UsageViewState>((set) => ({
  selection: DEFAULT_USAGE_PERIOD,
  // Upstream's default, so the numbers match what the provider tabs show until changed.
  scope: 'orca',
  allComputers: false,
  setSelection: (selection) => set({ selection }),
  setScope: (scope) => set({ scope }),
  setAllComputers: (allComputers) => set({ allComputers })
}))
