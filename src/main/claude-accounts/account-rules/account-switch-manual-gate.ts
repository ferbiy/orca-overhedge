// Overhedge: the switch gate (hooks, allow-list) for moves a person asks for: `orca account
// migrate`, /orca-account, /orca-migrate and the account pill. Nothing moves when any selected
// chat would lose hooks. See OVERHEDGE.md, "Account rules".
import {
  runClaudeChatMigration,
  type ClaudeChatAccountDeps,
  type ClaudeChatMigrationRequest
} from '../chat-pins/claude-chat-account-commands'
import { resolveClaudeMigrationTarget } from '../chat-pins/claude-chat-account-migration'
import { accountRulesEngine } from './account-rules-engine'

/** Null when the move may go ahead; otherwise the lines that say why nothing changed. */
export async function gateClaudeChatMigration(
  deps: ClaudeChatAccountDeps,
  request: ClaudeChatMigrationRequest
): Promise<string[] | null> {
  if (request.unpin === true || !request.to || request.dryRun === true) {
    return null
  }
  const target = resolveClaudeMigrationTarget(deps.router.savedAccounts(), request.to)
  if (!target.ok) {
    return null
  }
  const plan = runClaudeChatMigration(deps, { ...request, dryRun: true }).plan ?? []
  const hostAccount = deps.router.selectedProfile()?.accountId ?? null
  const sources = new Set<string | null>()
  for (const row of plan) {
    if (row.included && row.status === 'ready' && row.from.accountId !== target.account.id) {
      sources.add(row.from.source === 'unknown' ? hostAccount : row.from.accountId)
    }
  }
  const refusals: string[] = []
  for (const from of sources) {
    const gate = await accountRulesEngine().manualGate(from, target.account.id)
    if (!gate.ok) {
      refusals.push(`  ${gate.reason}`)
    }
  }
  return refusals.length
    ? ['Nothing changed: the move would drop hooks or leave the allowed accounts.', ...refusals]
    : null
}
