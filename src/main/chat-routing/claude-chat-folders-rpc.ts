// Overhedge: `agentSession.claudeFolders`, the desktop `/add-dir` panel's list, add and remove (on
// the chat's own host: this computer or a paired server). See OVERHEDGE.md, "Claude Code panels".
import { defineMethod } from '../runtime/rpc/core'
import { requireStructuredSessionHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { canonicalClaudeChatId } from '../claude-accounts/chat-pins/claude-chat-account-pins'
import { liveClaudeChatStatusSession } from '../claude/chat-status/claude-chat-status-sessions'
import {
  claudeChatFolderStore,
  type ClaudeChatFolderStore
} from '../claude/chat-status/claude-chat-folder-store'
import {
  OVERHEDGE_CLAUDE_FOLDERS_METHOD,
  OverhedgeClaudeFoldersParams,
  type OverhedgeClaudeFolders,
  type OverhedgeClaudeFoldersAction
} from '#shared/rpc-contract/overhedge-claude-folders-params'
import { liveClaudeChatStatusFacts } from './claude-chat-status'
import {
  CLAUDE_FOLDERS_APPLY_TIMEOUT_MS,
  isHostDirectory,
  runClaudeFolders
} from './claude-chat-folders'

export const CLAUDE_CHAT_FOLDERS_ONLY_CLAUDE = '/add-dir is available in Claude chats only.'

export async function claudeChatFolders(
  host: Pick<StructuredAgentSessionHost, 'deps'>,
  request: { sessionId: string; action: OverhedgeClaudeFoldersAction; path?: string },
  store: ClaudeChatFolderStore = claudeChatFolderStore(),
  isDirectory: (path: string) => Promise<boolean> = isHostDirectory
): Promise<OverhedgeClaudeFolders> {
  const { sessionId } = request
  const record = host.deps.store.getRecord(sessionId)
  if (!record || record.provider !== 'claude') {
    throw new Error(CLAUDE_CHAT_FOLDERS_ONLY_CLAUDE)
  }
  const session = liveClaudeChatStatusSession(sessionId)
  const live = await liveClaudeChatStatusFacts(session)
  const reported = Array.isArray(live?.init?.additional_directories)
    ? live.init.additional_directories.filter((entry): entry is string => typeof entry === 'string')
    : []
  const initCwd = typeof live?.init?.cwd === 'string' ? live.init.cwd : undefined
  const cwd = initCwd ?? live?.cwd ?? record.launchDirectory
  const key = canonicalClaudeChatId(sessionId)
  const connection = session?.connection
  return runClaudeFolders(sessionId, request.action, request.path, {
    get: () => store.get(key),
    set: (folders) => store.set(key, folders),
    ...(connection?.applyFlagSettings
      ? {
          apply: async (folders: readonly string[]) => {
            await connection.applyFlagSettings?.(
              { permissions: { additionalDirectories: [...folders] } },
              { timeoutMs: CLAUDE_FOLDERS_APPLY_TIMEOUT_MS }
            )
          }
        }
      : {}),
    isDirectory,
    reported,
    ...(cwd ? { cwd } : {})
  })
}

export const CLAUDE_CHAT_FOLDERS_METHODS = [
  defineMethod({
    name: OVERHEDGE_CLAUDE_FOLDERS_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    share: 'not-shared',
    params: OverhedgeClaudeFoldersParams,
    handler: async (params, ctx): Promise<OverhedgeClaudeFolders> =>
      claudeChatFolders(
        requireStructuredSessionHost(ctx, params.sessionId, params.action === 'list'),
        params
      )
  })
]
