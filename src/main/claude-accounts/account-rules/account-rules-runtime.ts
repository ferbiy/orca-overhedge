// Overhedge: what the account rules engine reads from the running host. The runtime is handed over
// once at construction (a slot in deferred-external-conversations.ts) and only read later.
import type { RpcContext } from '../../runtime/rpc/core'
import type { AccountSwitchSettings } from '../../providers/accounts/automatic-switch-reason'
import type { RateLimitService } from '../../rate-limits/service/rate-limit-service'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { getClaudeProfileRouter } from '../profiles/routing/claude-profile-installed-router'
import type { ClaudeProfileRouter } from '../profiles/routing/claude-profile-router'

export type AccountRulesHost = {
  runtime: () => RpcContext['runtime'] | null
  router: () => ClaudeProfileRouter | null
  host: () => StructuredAgentSessionHost | null
  settings: () => AccountSwitchSettings | null
  rateLimits: () => RateLimitService | null
  now: () => number
  log: (line: string) => void
}

let installed: unknown = null

export function setAccountRulesRuntime(runtime: unknown): void {
  installed = runtime
}

function runtimeOrNull(): RpcContext['runtime'] | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the object handed over at construction is the OrcaRuntimeService itself (orca-runtime-agent-transitions passes `this`); only its public members are read.
  return (installed as RpcContext['runtime'] | null) ?? null
}

export const accountRulesHost: AccountRulesHost = {
  runtime: runtimeOrNull,
  router: () => getClaudeProfileRouter() ?? null,
  host: () => getStructuredAgentSessionHost() ?? null,
  settings: () => {
    try {
      return runtimeOrNull()?.requireStore().getSettings() ?? null
    } catch {
      return null
    }
  },
  rateLimits: () => {
    try {
      return runtimeOrNull()?.getUsageRateLimits() ?? null
    } catch {
      return null
    }
  },
  now: () => Date.now(),
  log: (line) => console.warn(`[overhedge:account-rules] ${line}`)
}
