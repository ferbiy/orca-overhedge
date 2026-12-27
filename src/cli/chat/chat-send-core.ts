// Overhedge: `orca chat send`'s types, refusal, receipt reading and send-limit calls, shared by the
// direct routes (chat-send.ts) and the hub relay (chat-send-hub.ts). See OVERHEDGE.md, "Send to any
// chat by name" and "Chat send limits and hub relay".
import type { ChatDirectory } from '../../shared/chat-routing/chat-directory-contracts'
import type { ChatCandidate, ChatRoute } from '../../shared/chat-routing/chat-route'
import type { ChatSendLimitResult } from '../../shared/chat-routing/chat-send-limit-contract'

export const CHAT_MESSAGE_TYPES = ['status', 'question', 'handoff'] as const
export type ChatMessageType = (typeof CHAT_MESSAGE_TYPES)[number]

export function isChatMessageType(value: string): value is ChatMessageType {
  return CHAT_MESSAGE_TYPES.some((type) => type === value)
}

export type ChatSendRequest = {
  to: string
  body: string
  subject?: string
  type: ChatMessageType
  dryRun: boolean
  /** Through a hub: let the send wait up to 24 h for the relaying computer. */
  queue?: boolean
  /** Through a hub: the paired computer that relays (its name or installation id). */
  via?: string
}

/** What `orchestration.send` is called with; `on` only for a chat on a paired server, `onClient`
 *  for a chat on a desktop that pulls from this host or a hub relay through a paired computer. */
export type ChatSendMail = {
  to: string
  on?: string
  onClient?: string
  subject: string
  body: string
  type: ChatMessageType
}

/** One limit call to this host; null when the host has no limits (an older build). */
export type ChatSendLimitCall = (params: {
  action: 'check' | 'record'
  to: string
  host: string
  name: string
  route: string
  length: number
}) => Promise<ChatSendLimitResult | null>

export type ChatSendDeps = {
  directory: (options: { localOnly: boolean }) => Promise<ChatDirectory>
  send: (mail: ChatSendMail) => Promise<unknown>
  /** Per (sender, recipient) limits and the audit line, kept by the host process. */
  limit?: ChatSendLimitCall
  /** Paired computers connected now that can relay; null when the host can't tell (older build). */
  hubComputers?: () => Promise<{ name: string; onClient: string }[] | null>
  now?: () => number
}

/** A hub relay: through a paired computer, to a server this host is not paired with. */
export type ChatHubRoute = { kind: 'hub'; via: string; server: string }

export type ChatSendReceipt = {
  status: 'delivered' | 'held' | 'queued' | 'awaiting-approval' | 'dry-run'
  messageId: string | null
  /** Why it waits, when `queued`: the recipient's computer is away, or (`--on-client`) it takes
   *  the mail on its next pull. */
  queuedReason?: string
  route: (ChatRoute | ChatHubRoute) & { host: string }
  to: {
    address: string
    target: string
    name: string
    matchedBy: 'name' | 'title' | 'address'
    host: string
    workspace: string
    agent: string
  }
  /** The `orchestration send` this resolves to (what a dry run would send). */
  command: string
  warnings?: string[]
}

export class ChatSendRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly candidates?: ChatCandidate[]
  ) {
    super(message)
  }
}

export function shellWord(text: string): string {
  return /^[A-Za-z0-9._:@/-]+$/.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`
}

export function orchestrationCommand(mail: Omit<ChatSendMail, 'body'>): string {
  return [
    'orca orchestration send',
    `--to ${mail.to}`,
    mail.on ? `--on ${shellWord(mail.on)}` : null,
    mail.onClient ? `--on-client ${shellWord(mail.onClient)}` : null,
    `--type ${mail.type}`,
    `--subject ${shellWord(mail.subject)}`,
    '--body <message>'
  ]
    .filter(Boolean)
    .join(' ')
}

type SendAnswer = {
  message?: { id?: unknown }
  /** `--on-client`: the computer it was queued for. */
  client?: unknown
  /** `--on-client` to an away computer (Overhedge): why it waits. */
  queued?: { reason?: unknown }
  relay?: { messageId?: unknown }
  warnings?: { code?: unknown; message?: unknown }[]
}

function isSendAnswer(value: unknown): value is SendAnswer {
  return typeof value === 'object' && value !== null
}

export function receiptOf(
  answer: unknown
): Pick<ChatSendReceipt, 'status' | 'messageId' | 'warnings' | 'queuedReason'> {
  if (!isSendAnswer(answer)) {
    return { status: 'delivered', messageId: null }
  }
  const warnings = (answer.warnings ?? []).flatMap((warning) =>
    typeof warning.message === 'string' ? [warning.message] : []
  )
  const held = (answer.warnings ?? []).some((warning) => warning.code === 'recipient_delivery_held')
  const relayId = typeof answer.relay?.messageId === 'string' ? answer.relay.messageId : null
  const messageId = typeof answer.message?.id === 'string' ? answer.message.id : relayId
  // `--on-client` mail always waits in this host's queue for the computer's pull.
  const queuedReason =
    typeof answer.queued?.reason === 'string'
      ? answer.queued.reason
      : typeof answer.client === 'string'
        ? `${answer.client} takes it on its next pull (it is connected, so within seconds).`
        : undefined
  return {
    status: held ? 'held' : queuedReason || (relayId && !answer.message) ? 'queued' : 'delivered',
    messageId,
    ...(queuedReason ? { queuedReason } : {}),
    ...(warnings.length > 0 ? { warnings } : {})
  }
}

export type LimitInfo = Omit<Parameters<ChatSendLimitCall>[0], 'action'>

export async function checkChatSendLimit(deps: ChatSendDeps, info: LimitInfo): Promise<void> {
  const checked = await deps.limit?.({ action: 'check', ...info })
  if (checked && !checked.ok) {
    throw new ChatSendRefusal(checked.code, checked.message)
  }
}

/** Counted after the send went; a failure to count never turns a sent message into an error. */
export async function recordChatSend(deps: ChatSendDeps, info: LimitInfo): Promise<void> {
  await deps.limit?.({ action: 'record', ...info }).catch(() => null)
}
