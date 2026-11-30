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
import type { ChatAddress } from '../../shared/chat-routing/chat-address'
import {
  formatHubRelayAddress,
  HUB_RELAY_QUEUE_TTL_MS
} from '../../shared/chat-routing/hub-relay-address'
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
 *  only for a hub relay through a paired computer. */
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
  relay?: { messageId?: unknown }
  warnings?: { code?: unknown; message?: unknown }[]
}

function isSendAnswer(value: unknown): value is SendAnswer {
  return typeof value === 'object' && value !== null
}

function receiptOf(answer: unknown): Pick<ChatSendReceipt, 'status' | 'messageId' | 'warnings'> {
  if (!isSendAnswer(answer)) {
    return { status: 'delivered', messageId: null }
  }
  const warnings = (answer.warnings ?? []).flatMap((warning) =>
    typeof warning.message === 'string' ? [warning.message] : []
  )
  const held = (answer.warnings ?? []).some((warning) => warning.code === 'recipient_delivery_held')
  const relayId = typeof answer.relay?.messageId === 'string' ? answer.relay.messageId : null
  const messageId = typeof answer.message?.id === 'string' ? answer.message.id : relayId
  return {
    status: held ? 'held' : relayId && !answer.message ? 'queued' : 'delivered',
    messageId,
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
    const hubComputers = deps.hubComputers
    if (resolution.code === 'host_unknown' && host !== undefined && hubComputers) {
      return sendThroughHub(
        request,
        { ...parsed.address, host },
        subject,
        resolution.message,
        { ...deps, hubComputers }
      )
    }
    throw new ChatSendRefusal(resolution.code, resolution.message, resolution.candidates)
  }
  const { chat, route } = resolution
  const mail: ChatSendMail = {
    to: chat.address,
    ...(route.kind === 'paired' ? { on: route.on } : {}),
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
  const limit = {
    to: chat.address,
    host: route.kind === 'paired' ? (route.environmentId ?? route.on) : 'local',
    name: chatDisplayName(chat),
    route: route.kind,
    length: request.body.length
  }
  await checkChatSendLimit(deps, limit)
  const receipt = { ...receiptOf(await deps.send(mail)), ...base }
  await recordChatSend(deps, limit)
  return receipt
}

type LimitInfo = Omit<Parameters<ChatSendLimitCall>[0], 'action'>

async function checkChatSendLimit(deps: ChatSendDeps, info: LimitInfo): Promise<void> {
  const checked = await deps.limit?.({ action: 'check', ...info })
  if (checked && !checked.ok) {
    throw new ChatSendRefusal(checked.code, checked.message)
  }
}

/** Counted after the send went; a failure to count never turns a sent message into an error. */
async function recordChatSend(deps: ChatSendDeps, info: LimitInfo): Promise<void> {
  await deps.limit?.({ action: 'record', ...info }).catch(() => null)
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Which paired computer relays: `--via`, else the only one connected now. */
function pickHub(
  computers: readonly { name: string; onClient: string }[],
  request: ChatSendRequest,
  server: string
): { via: string; name: string; live: boolean } {
  const via = request.via?.trim()
  if (via) {
    const live = computers.find((computer) => same(computer.onClient, via) || same(computer.name, via))
    if (live) {
      return { via: live.onClient, name: live.name, live: true }
    }
    if (request.queue) {
      return { via, name: via, live: false }
    }
    throw new ChatSendRefusal(
      'remote_runtime_unavailable',
      `${via} is not connected to this host now, so it can't relay to ${server}. Add --queue to let the message wait for it (up to 24 h). Nothing was sent.`
    )
  }
  if (computers.length === 1) {
    return { via: computers[0]!.onClient, name: computers[0]!.name, live: true }
  }
  if (computers.length === 0) {
    throw new ChatSendRefusal(
      'host_unknown',
      `${server} is not paired with this host, and no paired computer is connected to relay to it. Pair the two servers (orca environment add), or name the computer with --via <computer> --queue to let it wait. Nothing was sent.`
    )
  }
  throw new ChatSendRefusal(
    'hub_ambiguous',
    `${server} is not paired with this host; pick the computer that relays with --via: ${computers.map((computer) => `${computer.name} (${computer.onClient})`).join(', ')}. Nothing was sent.`
  )
}

/** routing.md 2.2 case 4: a server this host is not paired with, through a paired computer that is.
 *  Only a chat's id reaches there: this host has no directory of that server's chats. */
async function sendThroughHub(
  request: ChatSendRequest,
  address: ChatAddress & { host: string },
  subject: string,
  unknownHost: string,
  deps: ChatSendDeps & Required<Pick<ChatSendDeps, 'hubComputers'>>
): Promise<ChatSendReceipt> {
  const computers = await deps.hubComputers()
  if (computers === null) {
    throw new ChatSendRefusal('host_unknown', unknownHost)
  }
  if (address.kind !== 'target') {
    throw new ChatSendRefusal(
      'hub_needs_address',
      `${address.host} is not paired with this host. Through a computer paired with both, only a chat's address reaches it: run orca chat list on that computer and send to "orca_session_id:<id>@${address.host}". Nothing was sent.`
    )
  }
  const hub = pickHub(computers, request, address.host)
  const now = deps.now?.() ?? Date.now()
  const mail: ChatSendMail = {
    to: formatHubRelayAddress({
      server: address.host,
      target: address.target,
      ...(request.queue ? { until: now + HUB_RELAY_QUEUE_TTL_MS } : {})
    }),
    onClient: hub.via,
    subject,
    body: request.body,
    type: request.type
  }
  const base = {
    route: { kind: 'hub' as const, via: hub.name, server: address.host, host: address.host },
    to: {
      address: `${address.target}@${address.host}`,
      target: address.target,
      name: address.target,
      matchedBy: 'address' as const,
      host: address.host,
      workspace: '',
      agent: ''
    },
    command: orchestrationCommand(mail)
  }
  if (request.dryRun) {
    return { status: 'dry-run', messageId: null, ...base }
  }
  const limit = {
    to: address.target,
    host: address.host,
    name: `${address.target} on ${address.host}`,
    route: 'hub',
    length: request.body.length
  }
  await checkChatSendLimit(deps, limit)
  const sent = receiptOf(await deps.send(mail))
  await recordChatSend(deps, limit)
  return {
    ...sent,
    status: hub.live ? 'awaiting-approval' : 'queued',
    ...base
  }
}

const SENT_VERB: Record<ChatSendReceipt['status'], string> = {
  delivered: 'Sent',
  held: 'Sent (held until the chat can take it)',
  queued: 'Queued',
  'awaiting-approval': 'Handed to the relaying computer',
  'dry-run': 'Would send'
}

function routeText(route: ChatSendReceipt['route']): string {
  switch (route.kind) {
    case 'local':
      return `local mail on ${route.host}`
    case 'paired':
      return `peer mail through this host's pairing with ${route.host} (--on ${route.on})`
    case 'hub':
      return `hub relay through ${route.via} to ${route.server}`
  }
}

export function formatChatSendReceipt(receipt: ChatSendReceipt): string {
  const who = `"${receipt.to.name}" (${[receipt.to.workspace, receipt.to.host, receipt.to.agent].filter(Boolean).join(' · ')})`
  const via = routeText(receipt.route)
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
          ...(receipt.warnings ?? []).map((warning) => `Warning: ${warning}`),
          ...hubNotes(receipt)
        ]
  if (receipt.to.matchedBy === 'title') {
    lines.push(
      `Note: matched by its Orca title; nobody named this chat. Name it with /rename to address it for sure.`
    )
  }
  return lines.join('\n')
}

function hubNotes(receipt: ChatSendReceipt): string[] {
  if (receipt.route.kind !== 'hub') {
    return []
  }
  return receipt.status === 'queued'
    ? [
        `It waits for ${receipt.route.via} to connect (up to 24 h); if it expires you get a notice.`
      ]
    : [
        `${receipt.route.via} relays it once a person there lets this server reach ${receipt.route.server} (Allow once or Always allow), or at once if they already did; a refusal comes back as a "Declined" reply.`
      ]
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
