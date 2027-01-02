// Overhedge: what the Claude per-chat account commands read from a host (its chats, terminal
// panes, orchestration db), for the RPC methods and the account rules engine alike.
import { getClaudeProfileRouter } from '../../../../claude-accounts/profiles/routing/claude-profile-installed-router'
import {
  orchestrationDbOf,
  type ClaudeChatAccountDeps
} from '../../../../claude-accounts/chat-pins/claude-chat-account-commands'
import type { StructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-host'
import type { RpcContext } from '../../core'
import { agentStatusRows } from './claude-terminal-restart-port'
import { buildClaudeChatDirectory } from '../../../../claude-accounts/chat-pins/claude-chat-directory'
import type { ClaudeChatDirectory } from '../../../../claude-accounts/chat-pins/claude-chat-account-plan'

function orchestrationDb(ctx: Pick<RpcContext, 'runtime'>) {
  try {
    return orchestrationDbOf(ctx.runtime.parts.orchestration.getOrchestrationDb())
  } catch {
    return null
  }
}

/** Claude terminal panes the agent-status hooks currently know about. */
function claudeTerminalChats(ctx: Pick<RpcContext, 'runtime'>) {
  return agentStatusRows(ctx)
    .filter((row) => row.agentType === 'claude' && row.paneKey)
    .map((row) => {
      const id = row.providerSession?.id
      return { paneKey: row.paneKey, claudeSessionId: typeof id === 'string' ? id : null }
    })
}

export function depsFor(
  ctx: Pick<RpcContext, 'runtime'>,
  host: StructuredAgentSessionHost
): ClaudeChatAccountDeps | null {
  const router = getClaudeProfileRouter()
  if (!router) {
    return null
  }
  return {
    router,
    records: () => host.deps.store.listRecords(),
    terminals: () => claudeTerminalChats(ctx),
    orchestrationDb: () => orchestrationDb(ctx),
    chatExists: (id) =>
      host.deps.store.getRecord(id) !== null || host.deps.store.isSessionUnreadable(id)
  }
}

/** Where each chat lives and what its user named it, read once per request (Move dialog rows). */
export function claudeChatDirectory(
  host: StructuredAgentSessionHost,
  ctx: Pick<RpcContext, 'runtime'>
): ClaudeChatDirectory {
  const store = host.deps.store
  let visibleSessionIds: ReadonlySet<string> | undefined
  try {
    const index = store.getVisibleSessionTabIndex()
    visibleSessionIds = index.present ? new Set(index.sessionIds) : undefined
  } catch {
    visibleSessionIds = undefined
  }
  return buildClaudeChatDirectory({
    records: store.listRecords(),
    terminals: agentStatusRows(ctx).map((row) => ({
      paneKey: row.paneKey,
      agentType: row.agentType,
      worktreeId: row.worktreeId
    })),
    visibleSessionIds
  })
}
