// Overhedge: "Send to chat…" delivery. See OVERHEDGE.md, "Send to chat".
//
// A person's message goes as ordinary agent mail from the chat they send it from, so the
// recipient sees that sender and can reply to it: the request `orchestration send` makes when that
// chat's agent runs it, sent in process with the chat's Orca session as its caller evidence. The
// dispatcher then verifies that the chat runs on this host and may act, routes `--on` to a paired
// server's peer mail, and keeps a retried request id to one mail.
import { randomUUID } from 'node:crypto'
import type { RpcRequest, RpcResponse } from '../runtime/rpc/core'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import { ORCHESTRATION_CONTRACT_VERSION } from '../../shared/orchestration/orchestration-runtime-capabilities'
import {
  sendToChatMailType,
  sendToChatSubject,
  sendToChatTextProblem,
  SEND_TO_CHAT_BODY_MAX,
  type SendToChatParamsInput,
  type SendToChatResult,
  type SendToChatWarning
} from '../../shared/chat-mentions/send-to-chat-contract'

const NOTHING_SENT = { effectsApplied: false } as const

/** Runs one runtime request in process, as the local `orca` CLI would. */
export type SendToChatDispatch = (request: RpcRequest) => Promise<RpcResponse>

export function sendToChatRequest(params: SendToChatParamsInput): RpcRequest {
  return {
    id: randomUUID(),
    authToken: 'overhedge-send-to-chat',
    method: 'orchestration.send',
    orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
    orchestrationRequestId: `send-to-chat:${params.requestId}`,
    // The chat's own Orca session, as its agent's environment would carry it.
    orchestrationCompatibilityEvidence: { agentSessionId: params.from },
    params: {
      from: `orca_session_id:${params.from}`,
      to: params.to,
      ...(params.on ? { on: params.on } : {}),
      type: sendToChatMailType(params.kind),
      subject: sendToChatSubject(params.kind),
      body: params.body
    }
  }
}

function warningsOf(result: unknown): SendToChatWarning[] {
  if (!result || typeof result !== 'object' || !('warnings' in result)) {
    return []
  }
  const { warnings } = result
  if (!Array.isArray(warnings)) {
    return []
  }
  return warnings.flatMap((warning: unknown) => {
    if (!warning || typeof warning !== 'object') {
      return []
    }
    const code = 'code' in warning && typeof warning.code === 'string' ? warning.code : null
    const message =
      'message' in warning && typeof warning.message === 'string' ? warning.message : null
    return code && message ? [{ code, message }] : []
  })
}

function messageIdOf(result: unknown): string | null {
  if (!result || typeof result !== 'object' || !('message' in result)) {
    return null
  }
  const { message } = result
  return message && typeof message === 'object' && 'id' in message && typeof message.id === 'string'
    ? message.id
    : null
}

/** Sends the person's message as mail from `params.from`. Throws the refusal, with its code, when
 *  nothing was sent. */
export async function sendToChatMail(
  params: SendToChatParamsInput,
  dispatch: SendToChatDispatch
): Promise<Exclude<SendToChatResult, { probe: true }>> {
  // The typed text is checked in the dialog too; the body here also carries the reply note.
  const problem = sendToChatTextProblem(params.body, SEND_TO_CHAT_BODY_MAX)
  if (problem) {
    throw new OrchestrationError(
      'invalid_argument',
      problem === 'slash'
        ? 'A message may not start with "/": a chat would run it as a command. Nothing was sent.'
        : problem === 'too-long'
          ? 'The message is too long. Nothing was sent.'
          : problem === 'empty'
            ? 'The message is empty. Nothing was sent.'
            : 'The message holds characters a chat would not show as text. Nothing was sent.',
      NOTHING_SENT
    )
  }
  const response = await dispatch(sendToChatRequest(params))
  if (!response.ok) {
    throw new OrchestrationError(response.error.code, response.error.message, response.error.data)
  }
  const { result } = response
  const server =
    result && typeof result === 'object' && 'server' in result && typeof result.server === 'string'
      ? result.server
      : undefined
  return {
    messageId: messageIdOf(result) ?? '',
    to: params.to,
    ...(server ? { server } : {}),
    warnings: warningsOf(result)
  }
}
