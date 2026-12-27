// Overhedge: the structured-session host as claude-chat-command-guard.ts uses it. Every call goes
// through methods the host already has (rename, regenerate name, setOption, Orca notes), so no new
// RPC is involved and released clients need nothing new.
import { structuredAgentSessionPayloadFingerprint } from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { orcaNotices } from '../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import type { StructuredAgentSessionCaller } from '../native-chat/agent-session-wire/host/structured-agent-session-host-types'
import type { ClaudeChatCommandHost } from './claude-chat-command-guard'
import { claudeChatStatusLine } from './claude-chat-status'
import { readClaudeChatStatus } from './claude-chat-status-rpc'
import { readClaudeChatMemory } from './claude-chat-memory-rpc'
import { claudeMemoryLine } from './claude-chat-memory'
import { readClaudeChatHooks } from './claude-chat-hooks-rpc'
import { claudeHooksLine } from './claude-chat-hooks'
import { claudeChatFolders } from './claude-chat-folders-rpc'
import { claudeFoldersLine } from './claude-chat-folders'
import { claudeChatExport } from './claude-chat-export-rpc'
import { claudeExportLine } from './claude-chat-export'
import { claudeHelpEntries, claudeHelpLine } from '../../shared/chat-routing/claude-chat-help'

const FAST_MODE_OPTION = 'fastMode'

export function claudeChatCommandHost(
  host: StructuredAgentSessionHost,
  caller: StructuredAgentSessionCaller
): ClaudeChatCommandHost {
  const record = (sessionId: string) => host.deps.store.getRecord(sessionId)
  const catalog: ClaudeChatCommandHost['catalog'] = (sessionId) => {
    const live = host.deps.adapter.readCommands?.(sessionId)
    if (live !== undefined) {
      return live
    }
    const atRest = record(sessionId)
    return atRest ? host.deps.adapter.atRestCommands?.snapshot?.(atRest).commands : undefined
  }
  return {
    provider: (sessionId) => record(sessionId)?.provider,
    catalog,
    appendOrcaNotice: orcaNotices(host),
    rename: async (sessionId, name) =>
      (await host.mutations.setUserConversationName(sessionId, name, 'rename')) !== null,
    regenerateName: (sessionId) => host.mutations.regenerateConversationName(sessionId),
    panelText: async (sessionId, name, argument) => {
      if (name === 'add-dir') {
        const folders = await claudeChatFolders(host, {
          sessionId,
          action: argument ? 'add' : 'list',
          ...(argument ? { path: argument } : {})
        })
        return folders.message ?? claudeFoldersLine(folders)
      }
      if (name === 'export') {
        // `/export <file>` saves in the chat's folder, as Claude Code's does; bare, it says how.
        return claudeExportLine(
          await claudeChatExport(host, {
            sessionId,
            action: argument ? 'save' : 'preview',
            ...(argument ? { fileName: argument } : {})
          })
        )
      }
      if (name === 'status') {
        return claudeChatStatusLine(await readClaudeChatStatus(host, sessionId))
      }
      if (name === 'hooks') {
        return claudeHooksLine(await readClaudeChatHooks(host, sessionId))
      }
      if (name === 'memory') {
        return claudeMemoryLine(await readClaudeChatMemory(host, sessionId))
      }
      return name === 'help' ? claudeHelpLine(claudeHelpEntries(catalog(sessionId))) : undefined
    },
    fastMode: (sessionId) => record(sessionId)?.options?.[FAST_MODE_OPTION] === 'true',
    setFastMode: async (sessionId, clientOperationId, on) => {
      const fence = record(sessionId)?.lease.runtimeFence
      if (fence === undefined) {
        return { ok: false, reason: 'this chat has no record' }
      }
      const fields = { key: FAST_MODE_OPTION, value: on ? 'true' : 'false' }
      const result = await host.mutations.setOption(caller, {
        envelope: {
          sessionId,
          clientOperationId: `${clientOperationId}:overhedge-fast`,
          expectedRuntimeFence: fence,
          payloadFingerprint: structuredAgentSessionPayloadFingerprint({
            method: 'agentSession.setOption',
            sessionId,
            fields
          })
        },
        ...fields
      })
      return result.ok ? { ok: true } : { ok: false, reason: result.refusal.message }
    },
    now: () => host.deps.now?.() ?? Date.now()
  }
}
