// Overhedge: `agentSession.claudeExport`, the desktop `/export` panel's preview and save (on the
// chat's own host: this computer or a paired server). See OVERHEDGE.md, "Claude Code panels".
import { defineMethod } from '../runtime/rpc/core'
import { requireStructuredSessionHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { projectStructuredAgentSessionMessages } from '#shared/agent-session/view/structured-agent-session-message-projection'
import { liveClaudeChatStatusSession } from '../claude/chat-status/claude-chat-status-sessions'
import {
  OVERHEDGE_CLAUDE_EXPORT_METHOD,
  OverhedgeClaudeExportParams,
  type OverhedgeClaudeExport,
  type OverhedgeClaudeExportAction
} from '#shared/rpc-contract/overhedge-claude-export-params'
import { liveClaudeChatStatusFacts } from './claude-chat-status'
import {
  claudeExportPreview,
  saveClaudeExport,
  type ClaudeExportFacts,
  type ClaudeExportWrite
} from './claude-chat-export'

export const CLAUDE_CHAT_EXPORT_ONLY_CLAUDE = '/export is available in Claude chats only.'

type ExportHost = Pick<StructuredAgentSessionHost, 'deps' | 'conversation'>

async function exportFacts(host: ExportHost, sessionId: string): Promise<ClaudeExportFacts> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record || record.provider !== 'claude') {
    throw new Error(CLAUDE_CHAT_EXPORT_ONLY_CLAUDE)
  }
  // The whole chat, long tool outputs as their start and end (as a hand-off reads it).
  const context = await (await host.conversation(sessionId)).journal.reads.continuationContext()
  const live = await liveClaudeChatStatusFacts(liveClaudeChatStatusSession(sessionId))
  const initCwd = typeof live?.init?.cwd === 'string' ? live.init.cwd : undefined
  const cwd = initCwd ?? live?.cwd ?? record.launchDirectory
  return {
    sessionId,
    messages: projectStructuredAgentSessionMessages(context.items, [], context.submissions),
    shortened: context.continued.length,
    truncated: context.truncated,
    ...(cwd ? { cwd } : {}),
    now: new Date(host.deps.now?.() ?? Date.now())
  }
}

export async function claudeChatExport(
  host: ExportHost,
  request: { sessionId: string; action: OverhedgeClaudeExportAction; fileName?: string },
  write?: ClaudeExportWrite
): Promise<OverhedgeClaudeExport> {
  const facts = await exportFacts(host, request.sessionId)
  return request.action === 'save'
    ? saveClaudeExport(facts, request.fileName, write)
    : claudeExportPreview(facts)
}

export const CLAUDE_CHAT_EXPORT_METHODS = [
  defineMethod({
    name: OVERHEDGE_CLAUDE_EXPORT_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    share: 'not-shared',
    params: OverhedgeClaudeExportParams,
    handler: async (params, ctx): Promise<OverhedgeClaudeExport> =>
      claudeChatExport(
        requireStructuredSessionHost(ctx, params.sessionId, params.action === 'preview'),
        params
      )
  })
]
