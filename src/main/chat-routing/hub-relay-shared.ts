// Overhedge: what the desktop hub relay's import and forward share: the grant and party prefixes,
// a held relay's shape, and the "Declined on <computer>" notice. See hub-relay.ts and OVERHEDGE.md,
// "Chat send limits and hub relay".
import type { z } from 'zod'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { PairedServerAskRow } from '../runtime/orchestration/db/federation/paired-server-asks-store'
import type { PairedServerAsks } from '../runtime/orchestration/federation/paired-server-asks/paired-server-asks-pull'
import { queuePeerMailReply } from '../runtime/orchestration/federation/peer-mail/peer-mail-delivery'
import { notifyPeerMailQueued } from '../runtime/orchestration/federation/peer-mail/peer-mail-waiters'
import { ClientAskPayload } from '../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import { replySubject } from '../../shared/orchestration/mailbox/reply-subject'
import { toSafeDisplayLine } from '../../shared/text/display-text-safety'
import {
  auditChatSend,
  chatSendLimits,
  type ChatSendAuditEntry,
  type ChatSendLimits
} from './chat-send-limits'

/** The pseudo agent id the admission store keeps the (A -> B) grant and A's waiting asks under. */
export const HUB_RELAY_GRANT_PREFIX = 'hub-relay:'
/** The local party of this computer's conversation with B, naming A's conversation it carries. */
export const HUB_RELAY_PARTY_PREFIX = 'hub-relay:'

export function hubRelayGrantId(targetEnvironmentId: string): string {
  return `${HUB_RELAY_GRANT_PREFIX}${targetEnvironmentId}`
}

export function isHubRelayRow(row: Pick<PairedServerAskRow, 'bot_id'>): boolean {
  return row.bot_id.startsWith(HUB_RELAY_GRANT_PREFIX)
}

export type ClientAsk = z.infer<typeof ClientAskPayload>

/** What a held relay row keeps: A's ask as it came, plus where it goes. */
export type HeldRelay = ClientAsk & {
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

export const DEFAULT_DEPS: HubRelayDeps = {
  limits: chatSendLimits,
  audit: auditChatSend,
  now: Date.now
}

export function safeJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function readHeld(payload: string): HeldRelay | null {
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

export function isDeclined(
  db: OrchestrationDb,
  conversationId: string,
  messageId: string
): boolean {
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
export function openReversedConversation(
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
export function relaySender(asks: PairedServerAsks, ask: ClientAsk): string {
  return `${asks.serverKey}/${ask.rootSession}/${ask.senderLabel}`
}
