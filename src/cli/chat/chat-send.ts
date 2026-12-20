// Overhedge: `orca chat send`, mail to a chat by the name its user gave it, on this host or a
// server this host paired, or through a paired computer to one it did not (chat-send-hub.ts). See
// OVERHEDGE.md, "Send to any chat by name".
import { parseChatAddress } from '../../shared/chat-routing/chat-address'
import {
  openChatKindLabel,
  type ChatDirectory
} from '../../shared/chat-routing/chat-directory-contracts'
import {
  chatDisplayName,
  matchChatHosts,
  resolveChatAddress,
  type ChatCandidate
} from '../../shared/chat-routing/chat-route'
import {
  chatMessageTextProblem,
  defaultChatSubject
} from '../../shared/chat-routing/chat-message-text'
import {
  ChatSendRefusal,
  checkChatSendLimit,
  orchestrationCommand,
  receiptOf,
  recordChatSend,
  type ChatSendDeps,
  type ChatSendMail,
  type ChatSendReceipt,
  type ChatSendRequest
} from './chat-send-core'
import { sendThroughHub } from './chat-send-hub'

export {
  CHAT_MESSAGE_TYPES,
  ChatSendRefusal,
  isChatMessageType,
  type ChatHubRoute,
  type ChatMessageType,
  type ChatSendDeps,
  type ChatSendLimitCall,
  type ChatSendMail,
  type ChatSendReceipt,
  type ChatSendRequest
} from './chat-send-core'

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
      return sendThroughHub(request, { ...parsed.address, host }, subject, resolution.message, {
        ...deps,
        hubComputers
      })
    }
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
  const limit = {
    to: chat.address,
    host:
      route.kind === 'paired'
        ? (route.environmentId ?? route.on)
        : route.kind === 'client'
          ? `client:${route.onClient}`
          : 'local',
    name: chatDisplayName(chat),
    route: route.kind,
    length: request.body.length
  }
  await checkChatSendLimit(deps, limit)
  const receipt = { ...receiptOf(await deps.send(mail)), ...base }
  await recordChatSend(deps, limit)
  return receipt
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
    case 'client':
      return `mail queued here for ${route.host}, which takes it when it pulls (--on-client ${route.onClient}; delivered when it is connected${route.connected ? ', as it is now' : ''})`
    case 'hub':
      return `hub relay through ${route.via} to ${route.server}`
  }
}

export function formatChatSendReceipt(receipt: ChatSendReceipt): string {
  const who = `"${receipt.to.name}" (${[receipt.to.workspace, receipt.to.host, receipt.to.agent].filter(Boolean).join(' \u00B7 ')})`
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
          ...(receipt.queuedReason ? [`Queued: ${receipt.queuedReason}`] : []),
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
    ? [`It waits for ${receipt.route.via} to connect (up to 24 h); if it expires you get a notice.`]
    : [
        `${receipt.route.via} relays it once a person there lets this server reach ${receipt.route.server} (Allow once or Always allow), or at once if they already did; a refusal comes back as a "Declined" reply.`
      ]
}

export function formatChatCandidates(candidates: readonly ChatCandidate[]): string {
  return candidates
    .map(
      (candidate) =>
        `  ${candidate.name} \u2014 ${candidate.detail}\n    --to "${candidate.address}"`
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
