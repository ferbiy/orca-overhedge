// Overhedge: `agent.sendToChat`, the "Send to chat…" dialog's delivery. See OVERHEDGE.md,
// "Send to chat".
import { defineMethod } from '../../core'
import type { RpcDispatcher } from '../../dispatcher'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import {
  SEND_TO_CHAT_METHOD,
  SendToChatParams,
  type SendToChatResult
} from '../../../../../shared/chat-mentions/send-to-chat-contract'
import { sendToChatMail } from '../../../../chat-routing/send-to-chat-mail'

// One per runtime, made on first use: the registry that lists this method also lists the send.
const dispatchers = new WeakMap<OrcaRuntimeService, Promise<RpcDispatcher>>()

function dispatcherFor(runtime: OrcaRuntimeService): Promise<RpcDispatcher> {
  let dispatcher = dispatchers.get(runtime)
  if (!dispatcher) {
    dispatcher = Promise.all([import('../../dispatcher'), import('../rpc-method-registry')]).then(
      ([{ RpcDispatcher }, { ALL_RPC_METHODS }]) =>
        new RpcDispatcher({ runtime, methods: ALL_RPC_METHODS })
    )
    dispatchers.set(runtime, dispatcher)
  }
  return dispatcher
}

/** Sends a person's message from a chat on this host to another open chat, as that chat's agent
 *  mail (`orchestration send`, `--on` for a chat on a paired server). Anyone who may already type
 *  into this host's chats (`agentSession.send`) may call it; the sending chat is verified as the
 *  CLI's caller is. */
export const SEND_TO_CHAT_METHODS = [
  defineMethod({
    name: SEND_TO_CHAT_METHOD,
    permission: 'workspace',
    params: SendToChatParams,
    handler: async (params, { runtime }): Promise<SendToChatResult> => {
      if (params.probe) {
        return { probe: true }
      }
      const { from, to, kind, body, requestId } = params
      if (!from || !to || !kind || body === undefined || !requestId) {
        throw new OrchestrationError(
          'invalid_argument',
          'Send to chat needs the sending chat, the recipient, the kind, the message and a request id. Nothing was sent.',
          { effectsApplied: false }
        )
      }
      const dispatcher = await dispatcherFor(runtime)
      return sendToChatMail(
        { from, to, kind, body, requestId, ...(params.on ? { on: params.on } : {}) },
        (request) => dispatcher.dispatch(request, { caller: { kind: 'local-cli' } })
      )
    }
  })
]
