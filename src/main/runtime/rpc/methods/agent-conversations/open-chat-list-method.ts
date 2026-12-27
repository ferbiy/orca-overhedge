// Overhedge: `agent.listOpenChats`, the composer's "Open chats" mentions, and `agent.chatDirectory`,
// the chats `orca chat send` reaches. See OVERHEDGE.md, "Chat mentions of open chats" and "Send
// to any chat by name".
import { defineMethod } from '../../core'
import { OpenChatListParams } from '../../../../../shared/rpc-contract/open-chat-list-params'
import { ChatDirectoryParams } from '../../../../../shared/rpc-contract/chat-directory-params'
import {
  OPEN_CHAT_LIST_METHOD,
  type OpenChatListResult,
  type OpenChatRow
} from '../../../../../shared/chat-mentions/open-chat-contracts'
import {
  CHAT_DIRECTORY_METHOD,
  type ChatDirectory
} from '../../../../../shared/chat-routing/chat-directory-contracts'
import { agentSessionProviderHandleChainHead } from '../../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import { readAgentSessionRecordStore } from '../../../orchestration/addressing/session-lineage/structured-session-lineage'
import { agentHookServer } from '../../../../agent-hooks/server/agent-hook-server'
import { claudeSessionRegistry } from '../../../../chat-mentions/claude-session-registry'
import { projectOpenChats } from '../../../../chat-mentions/open-chat-list'
import { buildChatDirectory, hostPairedServers } from '../../../../chat-routing/chat-directory'
import { clientChatDirectoryHosts } from '../../../../chat-routing/client-chat-directory'
import { SERVER_CHAT_MAIL_METHODS } from './server-chat-mail-method'
import { SERVER_CHAT_MAIL_HIDDEN } from '../../../../../shared/chat-routing/overhedge-hidden-features'
import type { OrcaRuntimeService } from '../../../orca-runtime'

// As `agent.list`: every workspace's open agents, so no workspace page hides one.
const OPEN_CHAT_WORKTREE_LIMIT = 10_000

export type LocalChatsRuntime = {
  parts: { overview: Pick<OrcaRuntimeService['parts']['overview'], 'getWorktreePs'> }
}

/** This host's own open chats; also what a desktop names to the servers it lets message them. */
export async function readLocalOpenChats(runtime: LocalChatsRuntime): Promise<OpenChatRow[]> {
  const [ps, claudeSessions] = await Promise.all([
    runtime.parts.overview.getWorktreePs(OPEN_CHAT_WORKTREE_LIMIT, true, false),
    claudeSessionRegistry.bySessionId()
  ])
  const records = readAgentSessionRecordStore()
  return projectOpenChats({
    ps,
    claudeSessions,
    conversation: (sessionId) => {
      const record = records?.getRecord(sessionId)
      if (!record) {
        return null
      }
      const head = agentSessionProviderHandleChainHead(record.providerHandleChain)
      return {
        conversationName: record.conversationName ?? null,
        conversationNameSource: record.conversationNameSource ?? null,
        claudeSessionId: head?.handle.nativeId ?? null
      }
    },
    terminalProviderSessionId: (paneKey) =>
      agentHookServer.getPublicStatusSnapshotForPane(paneKey)[0]?.providerSession?.id ?? null
  })
}

/** This host's own open chats; the desktop reads each paired server's from that server.
 *  Read-only: never sends to, starts or wakes an agent. */
export const OPEN_CHAT_METHODS = [
  defineMethod({
    name: OPEN_CHAT_LIST_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: OpenChatListParams,
    handler: async (_params, { runtime }): Promise<OpenChatListResult> => ({
      hosts: [{ hostId: 'local', chats: await readLocalOpenChats(runtime) }]
    })
  }),
  defineMethod({
    name: CHAT_DIRECTORY_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ChatDirectoryParams,
    handler: async (params, { runtime }): Promise<ChatDirectory> =>
      buildChatDirectory(
        {
          localRows: () => readLocalOpenChats(runtime),
          paired: hostPairedServers(),
          clients: () => clientChatDirectoryHosts(runtime)
        },
        { localOnly: params.localOnly === true }
      )
  }),
  // While hidden (overhedge-hidden-features.ts): not registered, so callers see method_not_found.
  ...(SERVER_CHAT_MAIL_HIDDEN ? [] : SERVER_CHAT_MAIL_METHODS)
]
