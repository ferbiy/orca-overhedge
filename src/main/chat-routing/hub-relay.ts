// Overhedge: the desktop as hub for server -> server chat mail when the two servers are not paired
// with each other (routing.md section 2.2 case 4, 2.4, 2.5). See OVERHEDGE.md, "Chat send limits and
// hub relay".
//
// Server A's agent sends `orchestration send --on-client <this computer> --to hub-relay:<B>/<chat>`.
// A queues it like any ask for this computer. Here, on import, it is admitted under a per-(A -> B)
// grant (overhedge-grants.ts, the fork's own table, id `hub-relay:<B's environment>`) into the
// paired-server ask store under that pseudo agent id. Without the grant the first relay from A to B
// waits for a person on our own card (hub-relay-cards.ts, shown in A's asking chat; not upstream's
// per-server prompt, which would let A's agents message every bot here); "Always allow" there is the
// grant. Once admitted this computer delivers it to B with
// its own `--on B` peer mail under a conversation of its own, mapped to A's by its local party. B's
// reply comes back on this computer's pull of B and goes on to A as the reply to A's ask. Refusals
// reach A's asker as "Declined on <computer>: <reason>".
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { isGeneratedId } from '../runtime/orchestration/db/generated-id'
import {
  getPairedServerAsk,
  holdPairedServerAsk
} from '../runtime/orchestration/db/federation/paired-server-asks-store'
import { getHubRelayCard, holdHubRelayCard } from './hub-relay-card-store'
import type { PairedServerAsks } from '../runtime/orchestration/federation/paired-server-asks/paired-server-asks-pull'
import { notifyPairedServerCardsChanged } from '../runtime/orchestration/federation/paired-server-asks/paired-server-card-notices'
import { ClientAskPayload } from '../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import {
  isHubRelayAddress,
  parseHubRelayAddress
} from '../../shared/chat-routing/hub-relay-address'
import { checkChatSendHops } from './chat-send-limits'
import { overhedgeGrants } from './overhedge-grants'
import {
  declineHubRelay,
  DEFAULT_DEPS,
  hubRelayGrantId,
  isDeclined,
  openReversedConversation,
  relaySender,
  safeJson,
  type HeldRelay,
  type HubRelayDeps,
  type PulledRelayItem
} from './hub-relay-shared'

export {
  declineHubRelay,
  HUB_RELAY_GRANT_PREFIX,
  HUB_RELAY_PARTY_PREFIX,
  hubRelayGrantId,
  isHubRelayRow,
  type HubRelayDeps,
  type PulledRelayItem
} from './hub-relay-shared'
export { forwardHubRelayReply, forwardHubRelayRow } from './hub-relay-forward'

/**
 * One item A queued for this computer. Returns false when it is no hub relay (upstream imports it);
 * true once it is decided: held for a card, admitted under the (A -> B) grant, or declined. A replay
 * changes nothing.
 */
export async function importHubRelayAsk(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  asks: PairedServerAsks | null | undefined,
  item: PulledRelayItem,
  deps: HubRelayDeps = DEFAULT_DEPS
): Promise<boolean> {
  if (!asks || item.kind !== 'client_ask') {
    return false
  }
  const parsed = ClientAskPayload.safeParse(safeJson(item.payload))
  if (!parsed.success || !isHubRelayAddress(parsed.data.to)) {
    return false
  }
  if (!isGeneratedId(item.conversationId, 'peerconv')) {
    // Upstream's import drops these the same way.
    return false
  }
  const ask = parsed.data
  if (
    db.peerMail.getPeerMailMessage(item.messageId) ||
    getPairedServerAsk(db, item.messageId) ||
    getHubRelayCard(db, item.messageId) ||
    isDeclined(db, item.conversationId, item.messageId)
  ) {
    return true
  }
  openReversedConversation(db, asks, item.conversationId)
  const decline = (reason: string, outcome: string, target = ask.to) => {
    declineHubRelay(runtime, db, {
      conversationId: item.conversationId,
      messageId: item.messageId,
      to: ask.to,
      subject: ask.subject,
      reason
    })
    deps.audit({
      role: 'hub',
      path: 'hub-relay',
      host: asks.serverName,
      target,
      route: 'hub',
      length: ask.body?.length ?? 0,
      outcome
    })
  }
  // Hidden (overhedge-grants.ts HIDDEN_STORE, as on build 60): A's asker hears it, nothing is held.
  if (overhedgeGrants().hidden) {
    decline(
      'the hub relay is turned off on this computer for now. Nothing was sent.',
      'relay_hidden'
    )
    return true
  }
  const address = parseHubRelayAddress(ask.to)
  if (!address.ok) {
    decline(`${address.message} Nothing was sent.`, address.code)
    return true
  }
  // A -> hub is one hop; the relay to B is the second and last.
  const hops = checkChatSendHops(1)
  if (!hops.ok) {
    decline(hops.message, hops.code)
    return true
  }
  const { server: written, target, until } = address.address
  if (until !== undefined && until <= deps.now()) {
    decline(`it expired before it could be relayed to ${written}. Nothing was sent.`, 'expired')
    return true
  }
  const server = await runtime.resolveOrchestrationWorkerServer(written).catch(() => null)
  if (!server) {
    decline(
      `${written} is not a server this computer is paired with, so it can't relay there. Nothing was sent.`,
      'unknown_server'
    )
    return true
  }
  if (server.environmentId === asks.environmentId) {
    decline(
      `${server.name} is the server the message came from; send there directly. Nothing was sent.`,
      'same_server'
    )
    return true
  }
  const recipient = `${target}@${server.environmentId}`
  const limited = deps.limits.check(
    relaySender(asks, ask),
    recipient,
    `${target} on ${server.name}`
  )
  if (!limited.ok) {
    decline(limited.message, limited.code, recipient)
    return true
  }
  const grant = hubRelayGrantId(server.environmentId)
  const held: HeldRelay = {
    ...ask,
    hubRelay: {
      environmentId: server.environmentId,
      serverName: server.name,
      target,
      ...(until !== undefined ? { until } : {})
    }
  }
  const allowed = overhedgeGrants().isAllowed(db, asks.serverKey, grant)
  const row = {
    message_id: item.messageId,
    conversation_id: item.conversationId,
    server_key: asks.serverKey,
    environment_id: asks.environmentId,
    root_session: ask.rootSession,
    payload: JSON.stringify(held)
  }
  if (allowed) {
    holdPairedServerAsk(db, { ...row, bot_id: grant, state: 'admit' })
  } else {
    holdHubRelayCard(db, { ...row, target_environment_id: server.environmentId })
    notifyPairedServerCardsChanged(runtime)
  }
  deps.audit({
    role: 'hub',
    path: 'hub-relay',
    host: asks.serverName,
    target: recipient,
    route: 'hub',
    length: ask.body?.length ?? 0,
    outcome: allowed ? 'admitted' : 'awaiting-approval'
  })
  return true
}
