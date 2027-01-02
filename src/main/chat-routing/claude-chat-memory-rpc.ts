// Overhedge: `agentSession.claudeMemory`, read-only, for the desktop `/memory` panel (which calls
// the chat's own host: this computer or a paired server). See OVERHEDGE.md, "Claude Code panels".
import { defineMethod } from '../runtime/rpc/core'
import { requireStructuredSessionHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { isLegacyAgentSessionAccountHome } from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { liveClaudeChatStatusSession } from '../claude/chat-status/claude-chat-status-sessions'
import {
  OVERHEDGE_CLAUDE_MEMORY_METHOD,
  OverhedgeClaudeMemoryParams,
  type OverhedgeClaudeMemory
} from '#shared/rpc-contract/overhedge-claude-memory-params'
import { liveClaudeChatStatusFacts } from './claude-chat-status'
import { readClaudeMemoryFiles, type ClaudeMemoryFs } from './claude-chat-memory'

export const CLAUDE_CHAT_MEMORY_ONLY_CLAUDE = '/memory is available in Claude chats only.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The running Claude's folder, account home and auto memory folder; at rest, the chat's launch
 *  folder and account home (auto memory needs the running Claude to say where it is). */
export async function readClaudeChatMemory(
  host: Pick<StructuredAgentSessionHost, 'deps'>,
  sessionId: string,
  fs?: ClaudeMemoryFs
): Promise<OverhedgeClaudeMemory> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record || record.provider !== 'claude') {
    throw new Error(CLAUDE_CHAT_MEMORY_ONLY_CLAUDE)
  }
  const live = await liveClaudeChatStatusFacts(liveClaudeChatStatusSession(sessionId))
  const paths = isRecord(live?.init?.memory_paths) ? live.init.memory_paths : undefined
  const auto = typeof paths?.auto === 'string' && paths.auto.length > 0 ? paths.auto : undefined
  const initCwd = typeof live?.init?.cwd === 'string' ? live.init.cwd : undefined
  const cwd = initCwd ?? live?.cwd ?? record.launchDirectory
  const configDir =
    live?.configDir ??
    (record.accountHome && isLegacyAgentSessionAccountHome(record.accountHome)
      ? record.accountHome.path
      : undefined)
  return readClaudeMemoryFiles(
    {
      sessionId,
      platform: process.platform,
      ...(cwd ? { cwd } : {}),
      ...(configDir ? { configDir } : {}),
      ...(auto ? { autoMemoryDir: auto } : {})
    },
    fs
  )
}

export const CLAUDE_CHAT_MEMORY_METHODS = [
  defineMethod({
    name: OVERHEDGE_CLAUDE_MEMORY_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    share: 'not-shared',
    params: OverhedgeClaudeMemoryParams,
    handler: async (params, ctx): Promise<OverhedgeClaudeMemory> =>
      readClaudeChatMemory(
        requireStructuredSessionHost(ctx, params.sessionId, true),
        params.sessionId
      )
  })
]
