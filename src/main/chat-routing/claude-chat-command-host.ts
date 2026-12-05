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

const FAST_MODE_OPTION = 'fastMode'

export function claudeChatCommandHost(
  host: StructuredAgentSessionHost,
  caller: StructuredAgentSessionCaller
): ClaudeChatCommandHost {
  const record = (sessionId: string) => host.deps.store.getRecord(sessionId)
  return {
    provider: (sessionId) => record(sessionId)?.provider,
    catalog: (sessionId) => {
      const live = host.deps.adapter.readCommands?.(sessionId)
      if (live !== undefined) {
        return live
      }
      const atRest = record(sessionId)
      return atRest ? host.deps.adapter.atRestCommands?.snapshot?.(atRest).commands : undefined
    },
    appendOrcaNotice: orcaNotices(host),
    rename: async (sessionId, name) =>
      (await host.setUserConversationName(sessionId, name, 'rename')) !== null,
    regenerateName: (sessionId) => host.regenerateConversationName(sessionId),
    panelText: async (sessionId, name) =>
      name === 'status'
        ? claudeChatStatusLine(await readClaudeChatStatus(host, sessionId))
        : undefined,
    fastMode: (sessionId) => record(sessionId)?.options?.[FAST_MODE_OPTION] === 'true',
    setFastMode: async (sessionId, clientOperationId, on) => {
      const fence = record(sessionId)?.lease.runtimeFence
      if (fence === undefined) {
        return { ok: false, reason: 'this chat has no record' }
      }
      const fields = { key: FAST_MODE_OPTION, value: on ? 'true' : 'false' }
      const result = await host.setOption(caller, {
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
