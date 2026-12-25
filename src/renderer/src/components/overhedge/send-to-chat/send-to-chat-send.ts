// Overhedge: the "Send to chat…" dialog's calls to this computer's Orca. See OVERHEDGE.md,
// "Send to chat".
import {
  SEND_TO_CHAT_METHOD,
  sendToChatDelivery,
  type SendToChatDelivery,
  type SendToChatKind,
  type SendToChatReceipt
} from '../../../../../shared/chat-mentions/send-to-chat-contract'
import type { SendToChatRow } from './send-to-chat-view-model'
import { translate } from '@/i18n/i18n'
import type { RpcMethodName } from '../../../../../shared/rpc-contract/rpc-params-catalog.generated'

/** Calls a method on this computer's Orca; the dialog passes `callRuntimeRpc` bound to local. */
export type SendToChatCall = (method: RpcMethodName, params: unknown) => Promise<unknown>

function field(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  return Object.entries(value).find(([name]) => name === key)?.[1]
}

function errorCode(error: unknown): string | undefined {
  const code = field(error, 'code')
  return typeof code === 'string' ? code : undefined
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message
  }
  const message = field(error, 'message')
  return typeof message === 'string' && message
    ? message
    : translate('overhedge.sendToChat.noAnswer', 'Orca did not answer.')
}

function receiptOf(value: unknown): SendToChatReceipt {
  const warnings = field(value, 'warnings')
  const server = field(value, 'server')
  return {
    messageId:
      typeof field(value, 'messageId') === 'string' ? String(field(value, 'messageId')) : '',
    to: typeof field(value, 'to') === 'string' ? String(field(value, 'to')) : '',
    ...(typeof server === 'string' ? { server } : {}),
    warnings: Array.isArray(warnings)
      ? warnings.flatMap((warning: unknown) => {
          const code = field(warning, 'code')
          const message = field(warning, 'message')
          return typeof code === 'string' && typeof message === 'string' ? [{ code, message }] : []
        })
      : []
  }
}

/** Whether this Orca offers Send to chat to this window: false on `method_not_found` (an older
 *  Orca) and on a refusal (a window that isn't the owner's), so the controls hide. */
export async function probeSendToChat(call: SendToChatCall): Promise<boolean> {
  try {
    await call(SEND_TO_CHAT_METHOD, { probe: true })
    return true
  } catch {
    return false
  }
}

// Refusals the method reports before any effect: the draft stays and the person can fix it.
const REFUSED_CODES = new Set([
  'invalid_argument',
  'forbidden',
  'not_found',
  'method_not_found',
  'unauthorized'
])

export type SendToChatOutcome = {
  delivery: SendToChatDelivery | { state: 'unknown'; reason: string }
  /** Keep the typed message: nothing was sent, or it is not known whether it was. */
  keepDraft: boolean
}

export async function sendToChat(
  call: SendToChatCall,
  args: {
    from: string
    fromLabel: string
    recipient: SendToChatRow
    kind: SendToChatKind
    message: string
    includeLink: boolean
    requestId: string
  }
): Promise<SendToChatOutcome> {
  const { recipient } = args
  try {
    const answer = await call(SEND_TO_CHAT_METHOD, {
      from: args.from,
      fromLabel: args.fromLabel,
      to: recipient.address,
      ...(recipient.on ? { on: recipient.on } : {}),
      toLabel: recipient.name,
      kind: args.kind,
      message: args.message,
      includeLink: args.includeLink,
      requestId: args.requestId
    })
    const delivery = sendToChatDelivery(receiptOf(answer), recipient.state === 'working')
    return { delivery, keepDraft: false }
  } catch (error) {
    const code = errorCode(error)
    // A runtime refusal carries its data on the response; a plain error on itself.
    const data = field(field(field(error, 'response'), 'error'), 'data') ?? field(error, 'data')
    const effectsApplied = field(data, 'effectsApplied')
    if ((code && REFUSED_CODES.has(code)) || effectsApplied === false) {
      return { delivery: { state: 'refused', reason: errorMessage(error) }, keepDraft: true }
    }
    // A lost answer: the same request id resends without a second mail.
    return { delivery: { state: 'unknown', reason: errorMessage(error) }, keepDraft: true }
  }
}

/** The toast's words for an outcome. */
export function sendToChatToast(
  outcome: SendToChatOutcome,
  recipient: Pick<SendToChatRow, 'name' | 'hostLabel'>
): { tone: 'success' | 'info' | 'error'; title: string; description?: string } {
  const to = { name: recipient.name, host: recipient.hostLabel }
  const { delivery } = outcome
  switch (delivery.state) {
    case 'delivered':
      return {
        tone: 'success',
        title: translate('overhedge.sendToChat.delivered', 'Delivered to {{name}} ({{host}})', to)
      }
    case 'queued':
      return {
        tone: 'info',
        title: translate('overhedge.sendToChat.queued', 'Queued for {{name}} ({{host}})', to),
        description: translate(
          'overhedge.sendToChat.queuedDetail',
          'It is running a turn; it reads the message when that turn ends.'
        )
      }
    case 'held':
      return {
        tone: 'info',
        title: translate('overhedge.sendToChat.held', 'Held for {{name}} ({{host}})', to),
        description: delivery.reason
      }
    case 'refused':
      return {
        tone: 'error',
        title: translate('overhedge.sendToChat.refused', 'Not sent to {{name}} ({{host}})', to),
        description: delivery.reason
      }
    case 'unknown':
      return {
        tone: 'error',
        title: translate(
          'overhedge.sendToChat.unknown',
          'Delivery to {{name}} ({{host}}) unknown',
          to
        ),
        description: translate(
          'overhedge.sendToChat.unknownDetail',
          "{{reason}} Your message is kept; Send again won't send it twice.",
          { reason: delivery.reason }
        )
      }
  }
}
