// Overhedge: the account home a pinned Claude chat must run under (see claude-chat-account-pins.ts).
import type {
  AgentSessionAccountHome,
  LegacyAgentSessionAccountHome
} from '../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import type { StructuredAgentSessionHostDeps } from '../../native-chat/agent-session-wire/host/structured-agent-session-host-types'
import { getClaudeProfileRouter } from '../profiles/routing/claude-profile-installed-router'
import { pinnedClaudeAccountForChat } from './claude-chat-account-pins'
import { claudeAccountPreparation } from './claude-chat-account-preparation'
import type { ClaudeProfileRouter } from '../profiles/routing/claude-profile-router'

type PinHomeRouter = Pick<
  ClaudeProfileRouter,
  'pointerPath' | 'savedAccounts' | 'coveredBySystemDefault' | 'accountHome' | 'systemDefaultHome'
>

/** Null when the chat has no usable pin, so callers keep upstream's follow-the-selection path.
 *  Must name the same folder `prepareClaudeLaunchAccount` launches a pinned chat under, or the
 *  host's wrong-account check would restart the chat on every send. */
export function pinnedClaudeLaunchAccountHome(
  orcaSessionId: string,
  router: PinHomeRouter | undefined = getClaudeProfileRouter()
): LegacyAgentSessionAccountHome | null {
  const pin = router ? pinnedClaudeAccountForChat(router, orcaSessionId) : null
  if (!router || !pin) {
    return null
  }
  try {
    return {
      variable: 'CLAUDE_CONFIG_DIR',
      path: claudeAccountPreparation(router, pin.accountId).configDir
    }
  } catch {
    return null
  }
}

/** The home a chat's next launch runs under, read once per sign-in, provider and pin. */
export function pinnedLaunchHome(
  homes: Map<string, Promise<AgentSessionAccountHome | null>>,
  witness: unknown,
  record: AgentSessionRecord,
  host: Pick<StructuredAgentSessionHostDeps, 'launchAccountHome'>
): Promise<AgentSessionAccountHome | null> {
  const { provider, sessionId } = record
  const pin = provider === 'claude' ? pinnedClaudeLaunchAccountHome(sessionId)?.path : null
  const target = JSON.stringify([witness, provider, pin ?? null])
  const launch = homes.get(target) ?? Promise.resolve(host.launchAccountHome?.(record) ?? null)
  homes.set(target, launch)
  return launch
}
