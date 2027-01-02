// Overhedge: `agentSession.claudeStatus`, read-only, for the desktop `/status` panel (which calls the
// chat's own host: this computer or a paired server). See OVERHEDGE.md, "Claude Code panels".
import { defineMethod } from '../runtime/rpc/core'
import { requireStructuredSessionHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { getClaudeProfileRouter } from '../claude-accounts/profiles/routing/claude-profile-installed-router'
import { remoteControlAccountLabel } from '../native-chat/agent-session-wire/orca-commands/structured-agent-session-remote-control-rpc'
import { liveClaudeChatStatusSession } from '../claude/chat-status/claude-chat-status-sessions'
import {
  OVERHEDGE_CLAUDE_STATUS_METHOD,
  OverhedgeClaudeStatusParams,
  type OverhedgeClaudeStatus
} from '#shared/rpc-contract/overhedge-claude-status-params'
import { claudeChatStatusFrom, liveClaudeChatStatusFacts } from './claude-chat-status'
import { CLAUDE_CHAT_MEMORY_METHODS } from './claude-chat-memory-rpc'
import { CLAUDE_CHAT_HOOKS_METHODS } from './claude-chat-hooks-rpc'
import { CLAUDE_CHAT_FOLDERS_METHODS } from './claude-chat-folders-rpc'
import { CLAUDE_CHAT_EXPORT_METHODS } from './claude-chat-export-rpc'
import { OPEN_DECISIONS_METHODS } from './open-decisions-rpc'

export const CLAUDE_CHAT_STATUS_ONLY_CLAUDE = '/status is available in Claude chats only.'

export async function readClaudeChatStatus(
  host: Pick<StructuredAgentSessionHost, 'deps'>,
  sessionId: string
): Promise<OverhedgeClaudeStatus> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record || record.provider !== 'claude') {
    throw new Error(CLAUDE_CHAT_STATUS_ONLY_CLAUDE)
  }
  const live = await liveClaudeChatStatusFacts(liveClaudeChatStatusSession(sessionId))
  let orcaAccount: string | undefined
  try {
    const router = getClaudeProfileRouter()
    orcaAccount = router ? remoteControlAccountLabel(router, record) : undefined
  } catch {
    // The account line is a hint; a failed read must not fail the panel.
    orcaAccount = undefined
  }
  return claudeChatStatusFrom({
    sessionId,
    record,
    ...(live ? { live } : {}),
    ...(orcaAccount ? { orcaAccount } : {})
  })
}

export const CLAUDE_CHAT_STATUS_METHODS = [
  defineMethod({
    name: OVERHEDGE_CLAUDE_STATUS_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    share: 'not-shared',
    params: OverhedgeClaudeStatusParams,
    handler: async (params, ctx): Promise<OverhedgeClaudeStatus> =>
      readClaudeChatStatus(
        requireStructuredSessionHost(ctx, params.sessionId, true),
        params.sessionId
      )
  }),
  // The other Claude Code panels' reads ride on the same registration.
  ...CLAUDE_CHAT_MEMORY_METHODS,
  ...CLAUDE_CHAT_HOOKS_METHODS,
  ...CLAUDE_CHAT_FOLDERS_METHODS,
  ...CLAUDE_CHAT_EXPORT_METHODS,
  // Decision alerts: a chat's open decisions, for the sidebar and notifications.
  ...OPEN_DECISIONS_METHODS
]
