// Overhedge: `agentSession.claudeHooks`, read-only, for the desktop `/hooks` panel (which calls the
// chat's own host: this computer or a paired server). See OVERHEDGE.md, "Claude Code panels".
import { defineMethod } from '../runtime/rpc/core'
import { requireStructuredSessionHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { isLegacyAgentSessionAccountHome } from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { liveClaudeChatStatusSession } from '../claude/chat-status/claude-chat-status-sessions'
import {
  OVERHEDGE_CLAUDE_HOOKS_METHOD,
  OverhedgeClaudeHooksParams,
  type OverhedgeClaudeHooks
} from '#shared/rpc-contract/overhedge-claude-hooks-params'
import { liveClaudeChatStatusFacts } from './claude-chat-status'
import { readClaudeHooksFiles, type ClaudeHooksRead } from './claude-chat-hooks'

export const CLAUDE_CHAT_HOOKS_ONLY_CLAUDE = '/hooks is available in Claude chats only.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The plugins the running Claude reported loading (`system/init` `plugins`). */
function initPlugins(init: Record<string, unknown> | undefined): { name: string; path: string }[] {
  const plugins = Array.isArray(init?.plugins) ? init.plugins : []
  return plugins.flatMap((entry) =>
    isRecord(entry) && typeof entry.name === 'string' && typeof entry.path === 'string'
      ? [{ name: entry.name, path: entry.path }]
      : []
  )
}

export async function readClaudeChatHooks(
  host: Pick<StructuredAgentSessionHost, 'deps'>,
  sessionId: string,
  read?: ClaudeHooksRead
): Promise<OverhedgeClaudeHooks> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record || record.provider !== 'claude') {
    throw new Error(CLAUDE_CHAT_HOOKS_ONLY_CLAUDE)
  }
  const live = await liveClaudeChatStatusFacts(liveClaudeChatStatusSession(sessionId))
  const initCwd = typeof live?.init?.cwd === 'string' ? live.init.cwd : undefined
  const cwd = initCwd ?? live?.cwd ?? record.launchDirectory
  const configDir =
    live?.configDir ??
    (record.accountHome && isLegacyAgentSessionAccountHome(record.accountHome)
      ? record.accountHome.path
      : undefined)
  return readClaudeHooksFiles(
    {
      sessionId,
      platform: process.platform,
      plugins: initPlugins(live?.init),
      ...(cwd ? { cwd } : {}),
      ...(configDir ? { configDir } : {})
    },
    read
  )
}

export const CLAUDE_CHAT_HOOKS_METHODS = [
  defineMethod({
    name: OVERHEDGE_CLAUDE_HOOKS_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    share: 'not-shared',
    params: OverhedgeClaudeHooksParams,
    handler: async (params, ctx): Promise<OverhedgeClaudeHooks> =>
      readClaudeChatHooks(
        requireStructuredSessionHost(ctx, params.sessionId, true),
        params.sessionId
      )
  })
]
