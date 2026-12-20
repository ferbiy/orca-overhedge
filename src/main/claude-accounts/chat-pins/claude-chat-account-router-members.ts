// Overhedge: the profile router's per-chat-pin member. Upstream's ClaudeProfileRouter sits at its
// 300-line cap (since 1.4.287), so it is declared here by interface merging and set on its
// prototype. runtime-auth-service.ts, which builds the router, loads this module first. The saved
// account list is upstream's `savedAccounts()` (1.4.316 replaced our `listAccounts`).
import { ClaudeProfileRouter } from '../profiles/routing/claude-profile-router'
import { prepareClaudeProfileForLaunch } from '../profiles/routing/claude-profile-launch-preparation'

declare module '../profiles/routing/claude-profile-router' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- SAFETY: This merge models the members installed on the prototype below.
  interface ClaudeProfileRouter {
    /** Sets up `accountId`'s folder, not the selection's; the launch then runs under
     *  claudeAccountPreparation(router, accountId). */
    prepareLaunchForAccount(accountId: string): Promise<void>
  }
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
