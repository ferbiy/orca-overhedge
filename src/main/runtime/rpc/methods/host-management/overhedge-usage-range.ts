// Overhedge: `overhedge.usage.range`, this host's token usage for any day range, with Claude usage
// split by account. Read-only. See src/shared/overhedge-usage/usage-range-contract.ts and
// OVERHEDGE.md, "Stats & Usage: period, all computers, accounts".
import { defineMethod } from '../../core'
import {
  OVERHEDGE_USAGE_RANGE_METHOD,
  OVERHEDGE_USAGE_RANGE_OPERATION,
  OVERHEDGE_USAGE_RANGE_VERSION,
  type OverhedgeUsageRangeResult
} from '../../../../../shared/overhedge-usage/usage-range-contract'
import { OverhedgeUsageRangeParams } from '../../../../../shared/rpc-contract/overhedge-usage-range-params'
import { invokeHostUsageAnalytics } from '../../../../usage/host-usage-analytics'
import { getClaudeProfileRouter } from '../../../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { labelClaudeAccountRows } from '../../../../overhedge-usage/claude-account-labels'
import type { OverhedgeUsageRangeAnswer } from '../../../../overhedge-usage/usage-range-service'
import { homedir } from 'node:os'
import { join } from 'node:path'

function claudeAccountDirectory() {
  const router = getClaudeProfileRouter()
  return {
    accounts: router?.savedAccounts() ?? [],
    accountHome: (accountId: string): string | null => {
      try {
        return router?.accountHome(accountId) ?? null
      } catch {
        return null
      }
    },
    systemDefaultHome: router?.systemDefaultHome() ?? join(homedir(), '.claude')
  }
}

export const OVERHEDGE_USAGE_METHODS = [
  defineMethod({
    name: OVERHEDGE_USAGE_RANGE_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: OverhedgeUsageRangeParams,
    handler: async (params, { runtime }): Promise<OverhedgeUsageRangeResult> => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: The usage service registers this operation with answerOverhedgeUsageRange.
      const answer = (await invokeHostUsageAnalytics({
        method: OVERHEDGE_USAGE_RANGE_OPERATION,
        params
      })) as OverhedgeUsageRangeAnswer
      return {
        version: OVERHEDGE_USAGE_RANGE_VERSION,
        hostId: runtime.getRuntimeId(),
        from: params.from,
        to: params.to,
        scope: params.scope,
        generatedAt: Date.now(),
        providers: answer.providers,
        accounts: answer.claudeAccounts
          ? {
              provider: 'claude',
              rows: labelClaudeAccountRows(answer.claudeAccounts.rows, claudeAccountDirectory()),
              trackedSince: answer.claudeAccounts.trackedSince
            }
          : null
      }
    }
  })
]
