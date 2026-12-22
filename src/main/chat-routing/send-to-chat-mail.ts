// Overhedge: "Send to chat..." delivery. See OVERHEDGE.md, "Send to chat".
//
// A person's message goes as ordinary agent mail from the chat they send it from, so the recipient
// sees that sender and can reply to it. Nothing here claims an identity: the sending chat is
// verified as upstream verifies an acting session (it runs on this host and may act now), its
// caller is built the way upstream's settled-worker follow-through builds one, and the registered
// `orchestration.send` handler runs with it, so that handler's own access check, routing and
// `--on` peer mail all apply. Only the owner's desktop window may ask for this (see
// refuseUnlessOwnerDesktop).
import type { RpcContext } from '../runtime/rpc/core'
import type { OrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import type { OrchestrationSessionParty } from '../runtime/orchestration/addressing/orchestration-party'
import type { OrchestrationSessionCaller } from '../runtime/orchestration/addressing/orchestration-caller-identity'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import type { ChatSendAuditEntry, ChatSendLimits } from './chat-send-limits'
import {
  describeSendToChatTextProblem,
  sendToChatBody,
  sendToChatMailType,
  sendToChatSubject,
  sendToChatTextProblem,
  type SendToChatReceipt,
  type SendToChatRequest,
  type SendToChatWarning
} from '../../shared/chat-mentions/send-to-chat-contract'

const NOTHING_SENT = { effectsApplied: false } as const

/** The `orchestration.send` params this sends with; the handler parses them as the CLI's are. */
export type SendToChatMailParams = {
  from: string
  to: string
  on?: string
  type: string
  subject: string
  body: string
}

export type SendToChatDeps = {
  /** Upstream's readActingSessionRecord: refuses a session that is not on this host or may not act. */
  readActingSession: (
    sessionId: string
  ) => Promise<{ sessionId: OrcaSessionId; record: { location: { workspaceId: string } } }>
  /** Upstream's resolveOrcaSessionParty against this host's orchestration database. */
  partyOf: (sessionId: OrcaSessionId) => OrchestrationSessionParty
  /** The registered `orchestration.send` handler, run with this caller. */
  send: (params: SendToChatMailParams, caller: OrchestrationSessionCaller) => Promise<unknown>
  /** Per (sender, recipient) send limits; none in tests that don't ask for them. */
  limits?: Pick<ChatSendLimits, 'check' | 'record'>
  /** One line per send: host, target, length, route; never the message. */
  audit?: (entry: ChatSendAuditEntry) => void
}

/** Only the person at this computer, in an Orca window, may write into another chat as one of
 *  their chats: never the `orca` CLI an agent runs, a plugin, a phone, or a paired client. */
export function refuseUnlessOwnerDesktop(
  ctx: Pick<RpcContext, 'caller' | 'clientId' | 'plugin' | 'pairedDeviceId' | 'callerScope'> &
    Partial<Pick<RpcContext, 'clientKind'>>
): void {
  const owner =
    ctx.caller?.kind === 'desktop' &&
    ctx.clientId === 'desktop-renderer' &&
    ctx.plugin === undefined &&
    !ctx.pairedDeviceId &&
    ctx.clientKind !== 'mobile' &&
    (ctx.callerScope === undefined || ctx.callerScope.kind === 'owner')
  if (!owner) {
    throw new OrchestrationError(
      'forbidden',
      'Send to chat is for the person using Orca on this computer, from an Orca window. Agents send with orca orchestration send. Nothing was sent.',
      NOTHING_SENT
    )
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

function messageIdOf(result: unknown): string {
  if (!result || typeof result !== 'object' || !('message' in result)) {
    return ''
  }
  const { message } = result
  return message && typeof message === 'object' && 'id' in message && typeof message.id === 'string'
    ? message.id
    : ''
}

function serverOf(result: unknown): string | undefined {
  return result &&
    typeof result === 'object' &&
    'server' in result &&
    typeof result.server === 'string'
    ? result.server
    : undefined
}

/** Sends the person's message as mail from the chat `request.from`. Throws the refusal, with its
 *  code, when nothing was sent. */
export async function sendToChatMail(
  request: SendToChatRequest,
  deps: SendToChatDeps
): Promise<SendToChatReceipt> {
  const problem = sendToChatTextProblem(request.message)
  if (problem) {
    throw new OrchestrationError(
      'invalid_argument',
      `${describeSendToChatTextProblem(problem)} Nothing was sent.`,
      NOTHING_SENT
    )
  }
  // The sending chat must be one of this host's sessions that may act right now.
  const { sessionId, record } = await deps.readActingSession(request.from)
  const caller: OrchestrationSessionCaller = Object.freeze({
    ...deps.partyOf(sessionId),
    sessionId,
    workspaceId: record.location.workspaceId
  })
  const recipient = `${request.to}@${request.on ?? 'local'}`
  const limited = deps.limits?.check(caller.address, recipient, request.toLabel || request.to)
  if (limited && !limited.ok) {
    throw new OrchestrationError(limited.code, limited.message, NOTHING_SENT)
  }
  const result = await deps.send(
    {
      // The chat's own mailbox: where the recipient's reply lands.
      from: caller.address,
      to: request.to,
      ...(request.on ? { on: request.on } : {}),
      type: sendToChatMailType(request.kind),
      subject: sendToChatSubject(request.kind),
      body: sendToChatBody({
        fromLabel: request.fromLabel,
        message: request.message,
        ...(request.includeLink
          ? { link: { address: caller.address, sameHost: request.on === undefined } }
          : {})
      })
    },
    caller
  )
  deps.limits?.record(caller.address, recipient)
  deps.audit?.({
    role: 'sender',
    path: 'send-to-chat',
    host: request.on ?? 'local',
    target: request.to,
    route: request.on ? 'paired' : 'local',
    length: request.message.length,
    outcome: 'sent'
  })
  const server = serverOf(result)
  return {
    messageId: messageIdOf(result),
    to: request.to,
    ...(server ? { server } : {}),
    warnings: warningsOf(result)
  }
}

const REQUEST_TTL_MS = 15 * 60_000
const REQUESTS_KEPT = 256

type Kept = { at: number; receipt: Promise<SendToChatReceipt> }

/** One mail per request id: a retry of a send that went (or is still going) gets that send's
 *  receipt; a retry of one refused before any effect sends again. In memory, for this process. */
export class SendToChatRequests {
  private readonly kept = new Map<string, Kept>()

  constructor(private readonly now: () => number = Date.now) {}

  run(
    key: { from: string; requestId: string },
    send: () => Promise<SendToChatReceipt>
  ): Promise<SendToChatReceipt> {
    const id = `${key.from}\0${key.requestId}`
    const at = this.now()
    for (const [kept, entry] of this.kept) {
      if (at - entry.at > REQUEST_TTL_MS) {
        this.kept.delete(kept)
      }
    }
    const existing = this.kept.get(id)
    if (existing) {
      return existing.receipt
    }
    const receipt = send()
    this.kept.set(id, { at, receipt })
    if (this.kept.size > REQUESTS_KEPT) {
      const oldest = this.kept.keys().next().value
      if (oldest !== undefined) {
        this.kept.delete(oldest)
      }
    }
    receipt.catch((error: unknown) => {
      if (!effectsMayHaveApplied(error)) {
        this.kept.delete(id)
      }
    })
    return receipt
  }
}

function effectsMayHaveApplied(error: unknown): boolean {
  const data = error instanceof OrchestrationError ? error.data : undefined
  return !(
    data &&
    typeof data === 'object' &&
    'effectsApplied' in data &&
    data.effectsApplied === false
  )
}
