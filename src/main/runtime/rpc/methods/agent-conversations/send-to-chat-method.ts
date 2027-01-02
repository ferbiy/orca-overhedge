// Overhedge: `agent.sendToChat`, the "Send to chat..." dialog's delivery. See OVERHEDGE.md,
// "Send to chat".
import { defineMethod, type RpcContext } from '../../core'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { resolveOrcaSessionParty } from '../../../orchestration/addressing/orchestration-party'
import { readActingSessionRecord } from '../../orchestration/callers/orchestration-session-caller'
import {
  SEND_TO_CHAT_METHOD,
  SendToChatParams,
  type SendToChatResult
} from '#shared/chat-mentions/send-to-chat-contract'
import {
  refuseUnlessOwnerDesktop,
  sendToChatMail,
  SendToChatRequests,
  type SendToChatMailParams
} from '../../../../chat-routing/send-to-chat-mail'
import { auditChatSend, chatSendLimits } from '../../../../chat-routing/chat-send-limits'
import type { OrchestrationSessionCaller } from '../../../orchestration/addressing/orchestration-caller-identity'

const requests = new SendToChatRequests()

/** The registered `orchestration.send`, parsed and run as the CLI's send is, with the verified
 *  sending chat as its caller: its own access check, routing and `--on` peer mail apply. Loaded on
 *  first use so this module does not pull the orchestration methods into the agent methods. */
async function runOrchestrationSend(
  ctx: RpcContext,
  params: SendToChatMailParams,
  caller: OrchestrationSessionCaller
): Promise<unknown> {
  const { ORCHESTRATION_SEND_METHODS } = await import('../orchestration/messaging/send-methods')
  const method = ORCHESTRATION_SEND_METHODS[0]
  const parsed = method.params.parse(params)
  return method.handler(parsed, {
    runtime: ctx.runtime,
    ...(ctx.signal ? { signal: ctx.signal } : {}),
    ...(ctx.mobileRelayHosts ? { mobileRelayHosts: ctx.mobileRelayHosts } : {}),
    orchestrationCaller: caller
  })
}

/** Sends a person's message from one of this host's chats to another open chat, as that chat's
 *  agent mail (`orchestration send`, `--on` for a chat on a paired server). Owner's desktop only. */
export const SEND_TO_CHAT_METHODS = [
  defineMethod({
    name: SEND_TO_CHAT_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: SendToChatParams,
    handler: async (params, ctx): Promise<SendToChatResult> => {
      refuseUnlessOwnerDesktop(ctx)
      if (params.probe) {
        return { probe: true }
      }
      const { from, to, kind, message, requestId } = params
      if (!from || !to || !kind || message === undefined || !requestId) {
        throw new OrchestrationError(
          'invalid_argument',
          'Send to chat needs the sending chat, the recipient, the kind, the message and a request id. Nothing was sent.',
          { effectsApplied: false }
        )
      }
      const request = {
        from,
        fromLabel: params.fromLabel ?? '',
        to,
        kind,
        message,
        includeLink: params.includeLink === true,
        requestId,
        ...(params.on ? { on: params.on } : {}),
        ...(params.toLabel ? { toLabel: params.toLabel } : {})
      }
      return requests.run({ from, requestId }, () =>
        sendToChatMail(request, {
          readActingSession: (sessionId) =>
            readActingSessionRecord(ctx.runtime, sessionId, SEND_TO_CHAT_METHOD),
          partyOf: (sessionId) =>
            resolveOrcaSessionParty(
              sessionId,
              ctx.runtime.parts.orchestration.getOrchestrationDb()
            ),
          send: (mail, caller) => runOrchestrationSend(ctx, mail, caller),
          limits: chatSendLimits,
          audit: auditChatSend
        })
      )
    }
  })
]
