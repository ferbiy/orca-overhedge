// Overhedge: the desktop hub relay's second half: an admitted relay goes to server B, and B's reply
// goes back to server A. See hub-relay.ts and OVERHEDGE.md, "Chat send limits and hub relay".
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import {
  dropPairedServerAsk,
  type PairedServerAskRow
} from '../runtime/orchestration/db/federation/paired-server-asks-store'
import {
  deliverPeerMail,
  peerMailPairing,
  queuePeerMailReply,
  requirePeerMailServer
} from '../runtime/orchestration/federation/peer-mail/peer-mail-delivery'
import { notifyPeerMailQueued } from '../runtime/orchestration/federation/peer-mail/peer-mail-waiters'
import { PeerMailRelayPayload } from '#shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import {
  declineHubRelay,
  DEFAULT_DEPS,
  HUB_RELAY_PARTY_PREFIX,
  readHeld,
  safeJson,
  type HubRelayDeps,
  type PulledRelayItem
} from './hub-relay-shared'
import { errorMessage } from '#shared/errors/error-message'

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
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const held = readHeld(row.payload)
  const pairing = db.peerMail.getPeerMailConversation(row.conversation_id)?.peer_fingerprint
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
  const machine = runtime.parts.host.readMachineName()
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
  const conversation = db.peerMail.openHomePeerMailConversation({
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
      decline(`${serverName} did not take it: ${errorMessage(error)}`, 'delivery_failed')
    }
    return
  }
  dropPairedServerAsk(db, row.message_id)
  deps.limits.record(
    `${row.server_key}/${held.rootSession}/${held.senderLabel}`,
    `${target}@${environmentId}`
  )
  // B's reply comes back on this computer's pull of B.
  runtime.parts.mail.ensureOrchestrationPeerMailRelay(server.environmentId)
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
  runtime: {
    parts: {
      host: Pick<OrcaRuntimeService['parts']['host'], 'readMachineName'>
      mail: Pick<OrcaRuntimeService['parts']['mail'], 'ensureOrchestrationPeerMailRelay'>
    }
  },
  db: OrchestrationDb,
  environmentId: string,
  item: PulledRelayItem,
  deps: Pick<HubRelayDeps, 'audit'> = DEFAULT_DEPS
): boolean {
  const conversation = db.peerMail.getPeerMailConversation(item.conversationId)
  const party = conversation?.local_party ?? ''
  if (
    conversation?.role !== 'home' ||
    conversation.environment_id !== environmentId ||
    !party.startsWith(HUB_RELAY_PARTY_PREFIX)
  ) {
    return false
  }
  const origin = db.peerMail.getPeerMailConversation(party.slice(HUB_RELAY_PARTY_PREFIX.length))
  const payload = PeerMailRelayPayload.safeParse(safeJson(item.payload))
  if (origin?.role !== 'peer' || !origin.environment_id || !payload.success) {
    // Nothing can take it; acknowledging keeps B's queue moving.
    console.warn(`[overhedge] Dropped hub relay reply ${item.messageId} from ${environmentId}`)
    return true
  }
  const machine = runtime.parts.host.readMachineName()
  queuePeerMailReply(db, origin.conversation_id, item.messageId, {
    ...payload.data,
    senderLabel: `${payload.data.senderLabel} via ${machine}`,
    replyTo: payload.data.replyTo ?? item.messageId
  })
  notifyPeerMailQueued(db.db)
  runtime.parts.mail.ensureOrchestrationPeerMailRelay(origin.environment_id)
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
