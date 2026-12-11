// Overhedge: `orca chat send` to a server this host is not paired with, through a paired computer
// that is (routing.md 2.2 case 4). See OVERHEDGE.md, "Chat send limits and hub relay".
import type { ChatAddress } from '../../shared/chat-routing/chat-address'
import {
  formatHubRelayAddress,
  HUB_RELAY_QUEUE_TTL_MS
} from '../../shared/chat-routing/hub-relay-address'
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

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Which paired computer relays: `--via`, else the only one connected now. */
function pickHub(
  computers: readonly { name: string; onClient: string }[],
  request: ChatSendRequest,
  server: string
): { via: string; name: string; live: boolean } {
  const via = request.via?.trim()
  if (via) {
    const live = computers.find(
      (computer) => same(computer.onClient, via) || same(computer.name, via)
    )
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
export async function sendThroughHub(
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
