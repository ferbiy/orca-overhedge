// Overhedge: the hub relay's own card. A relay from server A to server B with no (A -> B) grant waits
// here for a person's answer: Allow once, Always allow (the grant), or Deny. Kept apart from
// upstream's `paired_server_asks` cards, which since 1.4.291 are one prompt per server whose Allow
// means "agents on A may message every bot here": a relay card there would widen to that.
// An allowed card goes into upstream's ask store as an admitted row under `hub-relay:<B>`, where the
// admission pass hands it to forwardHubRelayRow. See OVERHEDGE.md, "Chat send limits and hub relay".
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  holdPairedServerAsk,
  type PairedServerAskRow
} from '../runtime/orchestration/db/federation/paired-server-asks-store'
import { admitPairedServerAsksNow } from '../runtime/orchestration/federation/paired-server-asks/paired-server-asks-loop'
import { notifyPairedServerCardsChanged } from '../runtime/orchestration/federation/paired-server-asks/paired-server-card-notices'
import type { HubRelayCard } from '#shared/chat-routing/hub-relay-card-contract'
import { toSafeDisplayLine } from '#shared/text/display-text-safety'
import { overhedgeGrants } from './overhedge-grants'
import { declineHubRelay, hubRelayGrantId, readHeld } from './hub-relay-shared'
import {
  dropHubRelayCard,
  getHubRelayCard,
  listHubRelayCards,
  type HubRelayCardRow
} from './hub-relay-card-store'

export type HubRelayDecision = 'once' | 'always' | 'deny'

/** The admitted row upstream's admission pass forwards (by its `hub-relay:` pseudo agent id). */
function admittedRow(card: HubRelayCardRow): Omit<PairedServerAskRow, 'created_at'> {
  return {
    message_id: card.message_id,
    conversation_id: card.conversation_id,
    server_key: card.server_key,
    environment_id: card.environment_id,
    root_session: card.root_session,
    bot_id: hubRelayGrantId(card.target_environment_id),
    payload: card.payload,
    state: 'admit'
  }
}

/** What the card shows: who on A wants to reach which chat on B. Nothing A wrote is trusted as more
 *  than one display line. */
export function hubRelayCardView(
  card: HubRelayCardRow,
  serverName: string | null
): HubRelayCard | null {
  const held = readHeld(card.payload)
  if (!held) {
    return null
  }
  return {
    messageId: card.message_id,
    environmentId: card.environment_id,
    serverName,
    rootSession: card.root_session,
    from: toSafeDisplayLine(held.sender?.name ?? held.senderLabel) || 'Agent',
    target: held.hubRelay.target,
    targetEnvironmentId: held.hubRelay.environmentId,
    targetServerName: toSafeDisplayLine(held.hubRelay.serverName) || held.hubRelay.environmentId,
    subject: toSafeDisplayLine(held.subject),
    createdAt: card.created_at
  }
}

/** A person's answer to a relay card; false when it no longer waits (answered elsewhere, or the
 *  pairing it came under is gone). */
export async function decideHubRelayCard(
  runtime: OrcaRuntimeService,
  messageId: string,
  decision: HubRelayDecision
): Promise<boolean> {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const card = getHubRelayCard(db, messageId)
  if (
    !card ||
    !(await runtime.parts.orchestration.isOrchestrationEnvironmentPaired(card.environment_id))
  ) {
    return false
  }
  if (decision === 'deny') {
    if (!dropHubRelayCard(db, messageId)) {
      return false
    }
    const held = readHeld(card.payload)
    declineHubRelay(runtime, db, {
      conversationId: card.conversation_id,
      messageId: card.message_id,
      to: held?.to ?? 'hub-relay',
      subject: held?.subject ?? 'Message',
      reason: 'a person there did not allow this relay. Nothing was sent.'
    })
    notifyPairedServerCardsChanged(runtime)
    return true
  }
  // Each card moves once: only the answer that removes it admits it, so a second answer (or a
  // replayed one) admits nothing twice. The grant is written first, so a relay arriving meanwhile is
  // admitted by it rather than held.
  if (decision === 'always') {
    overhedgeGrants().set(db, {
      serverKey: card.server_key,
      environmentId: card.environment_id,
      grantId: hubRelayGrantId(card.target_environment_id),
      allowed: true
    })
  }
  const cards =
    decision === 'always'
      ? listHubRelayCards(db).filter(
          (other) =>
            other.server_key === card.server_key &&
            other.target_environment_id === card.target_environment_id
        )
      : [card]
  const moved = cards.filter((each) => {
    if (!dropHubRelayCard(db, each.message_id)) {
      return false
    }
    holdPairedServerAsk(db, admittedRow(each))
    return true
  })
  if (moved.length > 0) {
    notifyPairedServerCardsChanged(runtime)
    runtime.parts.mail.ensureOrchestrationPeerMailRelay(card.environment_id)
    admitPairedServerAsksNow(runtime, card.environment_id)
  }
  return moved.some((each) => each.message_id === messageId)
}
