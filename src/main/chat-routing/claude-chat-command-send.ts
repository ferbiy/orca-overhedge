// Overhedge: the send hook for claude-chat-command-guard.ts, called from
// structured-agent-session-send-compatibility.ts after `/rc` and `/orca-account`.
import type { RpcContext } from '../runtime/rpc/core'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { structuredCallerFor } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import { interceptClaudeChatCommand } from './claude-chat-command-guard'
import { claudeChatCommandHost } from './claude-chat-command-host'

export function interceptClaudeChatCommandSend(
  params: Parameters<StructuredAgentSessionHost['send']>[1],
  context: RpcContext,
  host: StructuredAgentSessionHost
) {
  return interceptClaudeChatCommand(
    claudeChatCommandHost(host, structuredCallerFor(context)),
    params
  )
}
