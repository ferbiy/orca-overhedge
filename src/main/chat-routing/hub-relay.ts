// Overhedge: the desktop as hub for server → server chat mail when the two servers are not paired
// with each other (routing.md section 2.2 case 4, 2.4, 2.5). See OVERHEDGE.md, "Chat send limits and
// hub relay".
//
// Server A's agent sends `orchestration send --on-client <this computer> --to hub-relay:<B>/<chat>`.
// A queues it like any ask for this computer. Here, on import, it is admitted under a per-(A → B)
// grant kept in the paired-server admission store (a pseudo agent id `hub-relay:<B's environment>`),
// so the first relay from A to B waits for a person's click on the same card a bot ask shows, in A's
// asking chat; "Always allow" there is the grant. Once admitted this computer delivers it to B with
// its own `--on B` peer mail under a conversation of its own, mapped to A's by its local party. B's
// reply comes back on this computer's pull of B and goes on to A as the reply to A's ask. Refusals
// reach A's asker as "Declined on <computer>: <reason>".
import type { z } from 'zod'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { isGeneratedId } from '../runtime/orchestration/db/generated-id'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import {
  dropPairedServerAsk,
  getPairedServerAsk,
  holdPairedServerAsk,
  isServerAllowed,
  type PairedServerAskRow
} from '../runtime/orchestration/db/federation/paired-server-asks-store'
import type { PairedServerAsks } from '../runtime/orchestration/federation/paired-server-asks/paired-server-asks-pull'
import { notifyPairedServerCardsChanged } from '../runtime/orchestration/federation/paired-server-asks/paired-server-card-notices'
import {
  deliverPeerMail,
  peerMailPairing,
  queuePeerMailReply,
  requirePeerMailServer
} from '../runtime/orchestration/federation/peer-mail/peer-mail-delivery'
import { notifyPeerMailQueued } from '../runtime/orchestration/federation/peer-mail/peer-mail-waiters'
import {
  ClientAskPayload,
  PeerMailRelayPayload
} from '../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import { replySubject } from '../../shared/orchestration/mailbox/reply-subject'
import { toSafeDisplayLine } from '../../shared/text/display-text-safety'
import {
  isHubRelayAddress,
  parseHubRelayAddress
} from '../../shared/chat-routing/hub-relay-address'
import {
  auditChatSend,
  chatSendLimits,
  checkChatSendHops,
  type ChatSendAuditEntry,
  type ChatSendLimits
} from './chat-send-limits'

/** The pseudo agent id the admission store keeps the (A → B) grant and A's waiting asks under. */
export const HUB_RELAY_GRANT_PREFIX = 'hub-relay:'
/** The local party of this computer's conversation with B, naming A's conversation it carries. */
export const HUB_RELAY_PARTY_PREFIX = 'hub-relay:'

export function hubRelayGrantId(targetEnvironmentId: string): string {
  return `${HUB_RELAY_GRANT_PREFIX}${targetEnvironmentId}`
}

export function isHubRelayRow(row: Pick<PairedServerAskRow, 'bot_id'>): boolean {
  return row.bot_id.startsWith(HUB_RELAY_GRANT_PREFIX)
}

type ClientAsk = z.infer<typeof ClientAskPayload>

/** What a held relay row keeps: A's ask as it came, plus where it goes. */
type HeldRelay = ClientAsk & {
  hubRelay: { environmentId: string; serverName: string; target: string; until?: number }
}

export type PulledRelayItem = {
  conversationId: string
  messageId: string
  kind?: string
  payload: string
}

export type HubRelayDeps = {
  limits: Pick<ChatSendLimits, 'check' | 'record'>
  audit: (entry: ChatSendAuditEntry) => void
  now: () => number
}

const DEFAULT_DEPS: HubRelayDeps = { limits: chatSendLimits, audit: auditChatSend, now: Date.now }

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function readHeld(payload: string): HeldRelay | null {
  const json = safeJson(payload)
  const ask = ClientAskPayload.safeParse(json)
  if (!ask.success || !json || typeof json !== 'object' || !('hubRelay' in json)) {
    return null
  }
  const relay = json.hubRelay
  if (
    !relay ||
    typeof relay !== 'object' ||
    !('environmentId' in relay) ||
    typeof relay.environmentId !== 'string' ||
    !('target' in relay) ||
    typeof relay.target !== 'string'
  ) {
    return null
  }
  const serverName =
    'serverName' in relay && typeof relay.serverName === 'string'
      ? relay.serverName
      : relay.environmentId
  const until = 'until' in relay && typeof relay.until === 'number' ? relay.until : undefined
  return {
    ...ask.data,
    hubRelay: {
      environmentId: relay.environmentId,
      serverName,
      target: relay.target,
      ...(until !== undefined ? { until } : {})
    }
  }
}

/** The name a waiting relay card shows for whom A's agent wants to reach. */
export function hubRelayCardName(
  row: Pick<PairedServerAskRow, 'bot_id' | 'payload'>
): string | null {
  if (!isHubRelayRow(row)) {
    return null
  }
  const held = readHeld(row.payload)
  return held ? `${held.hubRelay.target} on ${toSafeDisplayLine(held.hubRelay.serverName)}` : null
}

function isDeclined(db: OrchestrationDb, conversationId: string, messageId: string): boolean {
  return (
    db.db
      .prepare(
        `SELECT 1 FROM federation_relay_items
         WHERE dispatch_id = ? AND direction = 'to_home' AND message_id = ?`
      )
      .get(conversationId, `${messageId}_declined`) !== undefined
  )
}

/** A's asker hears why, on the reply route, so a question settles by its id; once per ask. */
export function declineHubRelay(
  runtime: Pick<OrcaRuntimeService, 'readMachineName'>,
  db: OrchestrationDb,
  ask: { conversationId: string; messageId: string; to: string; subject: string; reason: string }
): void {
  if (isDeclined(db, ask.conversationId, ask.messageId)) {
    return
  }
  const machine = runtime.readMachineName()
  queuePeerMailReply(db, ask.conversationId, `${ask.messageId}_declined`, {
    senderLabel: `Hub relay on ${machine}`,
    fromAddress: ask.to,
    subject: replySubject(ask.subject),
    body: `Declined on ${machine}: ${ask.reason}`,
    threadId: ask.messageId,
    replyTo: ask.messageId,
    notice: { requestId: ask.messageId }
  })
  notifyPeerMailQueued(db.db)
}

/** The conversation A opened for its agents' asks, as this computer keeps it (role `peer`). */
function openReversedConversation(
  db: OrchestrationDb,
  asks: PairedServerAsks,
  conversationId: string
): void {
  db.assertPeerMailConversation(conversationId, asks.pairing)
  if (!db.getPeerMailConversation(conversationId)) {
    db.db
      .prepare(
        `INSERT INTO peer_mail_conversations (conversation_id, role, peer_fingerprint, environment_id)
         VALUES (?, 'peer', ?, ?)`
      )
      .run(conversationId, asks.pairing, asks.environmentId)
  }
}

/** Whom A's ask is from, for the per-(sender, recipient) limit: A's key and the sender it names. */
function relaySender(asks: PairedServerAsks, ask: ClientAsk): string {
  return `${asks.serverKey}/${ask.rootSession}/${ask.senderLabel}`
}

/**
 * One item A queued for this computer. Returns false when it is no hub relay (upstream imports it);
 * true once it is decided: held for a card, admitted under the (A → B) grant, or declined. A replay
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
    db.getPeerMailMessage(item.messageId) ||
    getPairedServerAsk(db, item.messageId) ||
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
  const address = parseHubRelayAddress(ask.to)
  if (!address.ok) {
    decline(`${address.message} Nothing was sent.`, address.code)
    return true
  }
  // A → hub is one hop; the relay to B is the second and last.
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
  const allowed = isServerAllowed(db, asks.serverKey, grant)
  holdPairedServerAsk(db, {
    message_id: item.messageId,
    conversation_id: item.conversationId,
    server_key: asks.serverKey,
    environment_id: asks.environmentId,
    root_session: ask.rootSession,
    bot_id: grant,
    payload: JSON.stringify(held),
    state: allowed ? 'admit' : 'card'
  })
  if (!allowed) {
    notifyPairedServerCardsChanged(runtime, [grant])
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

function isNothingSent(error: unknown): boolean {
  if (!(error instanceof OrchestrationError)) {
    return false
  }
  const data = error.data
  return (
    !!data && typeof data === 'object' && 'effectsApplied' in data && data.effectsApplied === false
  )
}

/**
 * Delivers one admitted relay to B with this computer's own peer mail, under a conversation whose
 * local party names A's. B unreachable: a queued send (`until`) waits for the next pass, any other
 * is declined. Called from the admission pass for rows `isHubRelayRow` names.
 */
export async function forwardHubRelayRow(
  runtime: OrcaRuntimeService,
  row: PairedServerAskRow,
  deps: HubRelayDeps = DEFAULT_DEPS
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const held = readHeld(row.payload)
  const pairing = db.getPeerMailConversation(row.conversation_id)?.peer_fingerprint
  const decline = (reason: string, outcome: string) => {
    if (dropPairedServerAsk(db, row.message_id)) {
      declineHubRelay(runtime, db, {
        conversationId: row.conversation_id,
        messageId: row.message_id,
        to: held?.to ?? row.bot_id,
        subject: held?.subject ?? 'Message',
        reason
      })
    }
    deps.audit({
      role: 'hub',
      path: 'hub-relay',
      host: held?.hubRelay.serverName ?? row.bot_id,
      target: held?.hubRelay.target ?? '',
      route: 'hub',
      length: held?.body?.length ?? 0,
      outcome
    })
  }
  if (!held || !pairing) {
    decline('it could not be read here. Nothing was sent.', 'unreadable')
    return
  }
  const { environmentId, serverName, target, until } = held.hubRelay
  const queued = until !== undefined
  if (queued && until <= deps.now()) {
    decline(`it expired before ${serverName} could take it. Nothing was sent.`, 'expired')
    return
  }
  const machine = runtime.readMachineName()
  let server: Awaited<ReturnType<typeof requirePeerMailServer>>
  try {
    server = await requirePeerMailServer(runtime, environmentId, false, held.type)
  } catch (error) {
    if (isNothingSent(error) && error instanceof OrchestrationError) {
      decline(error.message, error.code)
      return
    }
    if (queued) {
      // Waits in 'admit' for the next pass, until it expires.
      return
    }
    decline(
      `${serverName} is not reachable from ${machine} right now. Nothing was sent; add --queue to let it wait.`,
      'unreachable'
    )
    return
  }
  const conversation = db.openHomePeerMailConversation({
    environmentId: server.environmentId,
    peerFingerprint: peerMailPairing(server),
    localParty: `${HUB_RELAY_PARTY_PREFIX}${row.conversation_id}`,
    localPaneKey: null
  })
  let heldWarnings: { message: string }[]
  try {
    heldWarnings = await deliverPeerMail(runtime, server, conversation, {
      // A's own id, so a retry is stored once on B and B's reply names A's ask.
      id: row.message_id,
      to: target,
      senderLabel: `${held.senderLabel} via ${machine}`,
      subject: held.subject,
      ...(held.body !== undefined ? { body: held.body } : {}),
      ...(held.type ? { type: held.type } : {}),
      ...(held.priority ? { priority: held.priority } : {}),
      ...(held.threadId ? { threadId: held.threadId } : {}),
      sender: held.sender ?? { name: null, computer: machine }
    })
  } catch (error) {
    if (isNothingSent(error) && error instanceof OrchestrationError) {
      decline(error.message, error.code)
      return
    }
    if (!queued) {
      decline(
        `${serverName} did not take it: ${error instanceof Error ? error.message : String(error)}`,
        'delivery_failed'
      )
    }
    return
  }
  dropPairedServerAsk(db, row.message_id)
  deps.limits.record(
    `${row.server_key}/${held.rootSession}/${held.senderLabel}`,
    `${target}@${environmentId}`
  )
  // B's reply comes back on this computer's pull of B.
  runtime.ensureOrchestrationPeerMailRelay(server.environmentId)
  deps.audit({
    role: 'hub',
    path: 'hub-relay',
    host: serverName,
    target,
    route: 'hub',
    length: held.body?.length ?? 0,
    outcome: heldWarnings.length > 0 ? 'held' : 'delivered'
  })
}

/**
 * A reply pulled from B on a conversation this computer opened as hub: it goes on to A as the reply
 * to A's ask, on A's conversation, and is never stored here. Returns false for any other item.
 */
export function forwardHubRelayReply(
  runtime: Pick<OrcaRuntimeService, 'readMachineName' | 'ensureOrchestrationPeerMailRelay'>,
  db: OrchestrationDb,
  environmentId: string,
  item: PulledRelayItem,
  deps: Pick<HubRelayDeps, 'audit'> = DEFAULT_DEPS
): boolean {
  const conversation = db.getPeerMailConversation(item.conversationId)
  const party = conversation?.local_party ?? ''
  if (
    conversation?.role !== 'home' ||
    conversation.environment_id !== environmentId ||
    !party.startsWith(HUB_RELAY_PARTY_PREFIX)
  ) {
    return false
  }
  const origin = db.getPeerMailConversation(party.slice(HUB_RELAY_PARTY_PREFIX.length))
  const payload = PeerMailRelayPayload.safeParse(safeJson(item.payload))
  if (origin?.role !== 'peer' || !origin.environment_id || !payload.success) {
    // Nothing can take it; acknowledging keeps B's queue moving.
    console.warn(`[overhedge] Dropped hub relay reply ${item.messageId} from ${environmentId}`)
    return true
  }
  const machine = runtime.readMachineName()
  queuePeerMailReply(db, origin.conversation_id, item.messageId, {
    ...payload.data,
    senderLabel: `${payload.data.senderLabel} via ${machine}`,
    replyTo: payload.data.replyTo ?? item.messageId
  })
  notifyPeerMailQueued(db.db)
  runtime.ensureOrchestrationPeerMailRelay(origin.environment_id)
  deps.audit({
    role: 'hub',
    path: 'hub-relay',
    host: environmentId,
    target: payload.data.fromAddress,
    route: 'hub-reply',
    length: payload.data.body.length,
    outcome: 'returned'
  })
  return true
}
