// Overhedge: `orca chat send`, mail to a chat by the name its user gave it, on this host or a
// server this host paired. See OVERHEDGE.md, "Send to any chat by name".
import { parseChatAddress } from '../../shared/chat-routing/chat-address'
import {
  openChatKindLabel,
  type ChatDirectory
} from '../../shared/chat-routing/chat-directory-contracts'
import {
  chatDisplayName,
  matchChatHosts,
  resolveChatAddress,
  type ChatCandidate,
  type ChatRoute
} from '../../shared/chat-routing/chat-route'
import {
  chatMessageTextProblem,
  defaultChatSubject
} from '../../shared/chat-routing/chat-message-text'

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
}

/** What `orchestration.send` is called with; `on` only for a chat on a paired server, `onClient`
 *  only for a chat on a desktop that pulls from this host. */
export type ChatSendMail = {
  to: string
  on?: string
  onClient?: string
  subject: string
  body: string
  type: ChatMessageType
}

export type ChatSendDeps = {
  directory: (options: { localOnly: boolean }) => Promise<ChatDirectory>
  send: (mail: ChatSendMail) => Promise<unknown>
}

export type ChatSendReceipt = {
  status: 'delivered' | 'held' | 'queued' | 'dry-run'
  messageId: string | null
  /** Why it waits, when `queued`: the recipient's computer is away, or (`--on-client`) it takes
   *  the mail on its next pull. */
  queuedReason?: string
  route: ChatRoute & { host: string }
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

function shellWord(text: string): string {
  return /^[A-Za-z0-9._:@/-]+$/.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`
}

function orchestrationCommand(mail: Omit<ChatSendMail, 'body'>): string {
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

function receiptOf(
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
    status: held
      ? 'held'
      : queuedReason || (relayId && !answer.message)
        ? 'queued'
        : 'delivered',
    messageId,
    ...(queuedReason ? { queuedReason } : {}),
    ...(warnings.length > 0 ? { warnings } : {})
  }
}

/** Resolve `--to` in this host's chat directory, pick the route, then send (or, dry, don't).
 *  Anything it can't route is refused before a word is sent. */
export async function runChatSend(
  request: ChatSendRequest,
  deps: ChatSendDeps
): Promise<ChatSendReceipt> {
  const parsed = parseChatAddress(request.to)
  if (!parsed.ok) {
    throw new ChatSendRefusal('invalid_argument', `${parsed.message} Nothing was sent.`)
  }
  const subject = request.subject?.trim() || defaultChatSubject(request.body)
  const problem = chatMessageTextProblem(request.body, subject)
  if (problem) {
    throw new ChatSendRefusal('invalid_argument', problem)
  }
  const host = parsed.address.host
  // A chat on this host needs no paired server read.
  const localOnly = host !== undefined && ['local', 'here', 'this'].includes(host.toLowerCase())
  const directory = await deps.directory({ localOnly })
  const resolution = resolveChatAddress(directory, parsed.address)
  if (!resolution.ok) {
    throw new ChatSendRefusal(resolution.code, resolution.message, resolution.candidates)
  }
  const { chat, route } = resolution
  const mail: ChatSendMail = {
    to: chat.address,
    ...(route.kind === 'paired' ? { on: route.on } : {}),
    ...(route.kind === 'client' ? { onClient: route.onClient } : {}),
    subject,
    body: request.body,
    type: request.type
  }
  const base = {
    route: { ...route, host: resolution.host.label },
    to: {
      address: resolution.address,
      target: chat.address,
      name: chatDisplayName(chat),
      matchedBy: resolution.matchedBy,
      host: resolution.host.label,
      workspace: chat.workspace,
      agent: openChatKindLabel(chat.kind, chat.agent)
    },
    command: orchestrationCommand(mail)
  }
  if (request.dryRun) {
    return { status: 'dry-run', messageId: null, ...base }
  }
  // TODO(overhedge): rate limit per (sender, recipient), routing.md section 2.5.
  return { ...receiptOf(await deps.send(mail)), ...base }
}

const SENT_VERB: Record<ChatSendReceipt['status'], string> = {
  delivered: 'Sent',
  held: 'Sent (held until the chat can take it)',
  queued: 'Queued',
  'dry-run': 'Would send'
}

export function formatChatSendReceipt(receipt: ChatSendReceipt): string {
  const who = `"${receipt.to.name}" (${[receipt.to.workspace, receipt.to.host, receipt.to.agent].filter(Boolean).join(' · ')})`
  const via =
    receipt.route.kind === 'local'
      ? `local mail on ${receipt.route.host}`
      : receipt.route.kind === 'client'
        ? `mail queued here for ${receipt.route.host}, which takes it when it pulls (--on-client ${receipt.route.onClient}; delivered when it is connected${receipt.route.connected ? ', as it is now' : ''})`
        : `peer mail through this host's pairing with ${receipt.route.host} (--on ${receipt.route.on})`
  const lines =
    receipt.status === 'dry-run'
      ? [
          `Would send to ${who}: ${receipt.to.address}`,
          `Route: ${via}`,
          `Same as: ${receipt.command}`,
          'Dry run: nothing was sent.'
        ]
      : [
          `${SENT_VERB[receipt.status]}${receipt.messageId ? ` ${receipt.messageId}` : ''} to ${who}`,
          `Route: ${via}`,
          ...(receipt.queuedReason ? [`Queued: ${receipt.queuedReason}`] : []),
          ...(receipt.warnings ?? []).map((warning) => `Warning: ${warning}`)
        ]
  if (receipt.to.matchedBy === 'title') {
    lines.push(
      `Note: matched by its Orca title; nobody named this chat. Name it with /rename to address it for sure.`
    )
  }
  return lines.join('\n')
}

export function formatChatCandidates(candidates: readonly ChatCandidate[]): string {
  return candidates
    .map(
      (candidate) => `  ${candidate.name} — ${candidate.detail}\n    --to "${candidate.address}"`
    )
    .join('\n')
}

/** `--host` for `orca chat list`: the hosts it names, or a refusal naming the ones there are. */
export function filterChatDirectory(
  directory: ChatDirectory,
  host: string | undefined
): ChatDirectory {
  if (host === undefined) {
    return directory
  }
  const hosts = matchChatHosts(directory, host)
  if (hosts.length === 0) {
    throw new ChatSendRefusal(
      'host_unknown',
      `${host} is not reachable from here: this host reaches ${directory.hosts.map((entry) => entry.label).join(', ')}.`
    )
  }
  return { hosts }
}
