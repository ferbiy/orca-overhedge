// Overhedge: the profile router's two per-chat-pin members. Upstream's ClaudeProfileRouter sits at
// its 300-line cap (since 1.4.287), so they are declared here by interface merging and set on its
// prototype. runtime-auth-service.ts, which builds the router, loads this module first.
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import { ClaudeProfileRouter } from '../profiles/routing/claude-profile-router'
import { prepareClaudeProfileForLaunch } from '../profiles/routing/claude-profile-launch-preparation'

declare module '../profiles/routing/claude-profile-router' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- SAFETY: This merge models the members installed on the prototype below.
  interface ClaudeProfileRouter {
    /** The host's managed Claude accounts, as saved in settings. */
    listAccounts(): ClaudeManagedAccount[]
    /** Sets up `accountId`'s folder, not the selection's; the launch then runs under
     *  claudeAccountPreparation(router, accountId). */
    prepareLaunchForAccount(accountId: string): Promise<void>
  }
}

ClaudeProfileRouter.prototype.listAccounts = function listAccounts(this: ClaudeProfileRouter) {
  return this['args'].getSettings().claudeManagedAccounts
}

// The router's own private setup steps, reached by element access so upstream's class stays as is.
ClaudeProfileRouter.prototype.prepareLaunchForAccount = async function prepareLaunchForAccount(
  this: ClaudeProfileRouter,
  accountId: string
): Promise<void> {
  await this['envReady']
  if (this.coveredBySystemDefault(accountId)) {
    return
  }
  await prepareClaudeProfileForLaunch(
    this['describe'](accountId),
    (profile) => this['setUp'](profile),
    this['args'].refreshWaitMs
  )
}
