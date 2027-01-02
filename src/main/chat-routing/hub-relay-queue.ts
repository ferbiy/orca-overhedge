// Overhedge: `orca chat send --queue` through a hub, on the sending server. A queued relay waits in
// this server's ordinary relay queue (an `--on-client` ask, kept until the computer pulls it) for at
// most its TTL. Past it, it is taken off the queue and its asker gets a notice, so a question never
// waits forever. The hub checks the same deadline on import. See OVERHEDGE.md, "Chat send limits
// and hub relay".
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { storePeerReply } from '../runtime/orchestration/federation/peer-mail/peer-reply-store'
import { replySubject } from '#shared/orchestration/mailbox/reply-subject'
import {
  HUB_RELAY_ADDRESS_PREFIX,
  parseHubRelayAddress
} from '#shared/chat-routing/hub-relay-address'
import { auditChatSend } from './chat-send-limits'

type QueuedRow = { dispatch_id: string; message_id: string; payload: string }

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function field(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object' || !(key in value)) {
    return undefined
  }
  return Object.getOwnPropertyDescriptor(value, key)?.value
}

/** Queued relays not pulled yet whose deadline passed. */
export function listExpiredHubRelays(db: OrchestrationDb, now: number): QueuedRow[] {
  const rows: QueuedRow[] = db.db
    .prepare(
      `SELECT dispatch_id, message_id, payload FROM federation_relay_items
       WHERE direction = 'to_worker' AND kind = 'client_ask' AND acked_at IS NULL
         AND instr(payload, ?) > 0`
    )
    .all(`"to":"${HUB_RELAY_ADDRESS_PREFIX}`)
    .map((row) => ({
      dispatch_id: String(row.dispatch_id),
      message_id: String(row.message_id),
      payload: String(row.payload)
    }))
  return rows.filter((row) => {
    const to = field(safeJson(row.payload), 'to')
    if (typeof to !== 'string') {
      return false
    }
    const address = parseHubRelayAddress(to)
    return address.ok && address.address.until !== undefined && address.address.until <= now
  })
}

/** Takes expired queued relays off the queue and tells each asker once. Never throws. */
export function expireQueuedHubRelays(
  runtime: OrcaRuntimeService,
  now: number = Date.now()
): number {
  let expired = 0
  try {
    const db = runtime.parts.orchestration.getOrchestrationDb()
    for (const row of listExpiredHubRelays(db, now)) {
      const taken = db.db
        .prepare(
          `UPDATE federation_relay_items SET acked_at = datetime('now')
           WHERE dispatch_id = ? AND direction = 'to_worker' AND message_id = ? AND acked_at IS NULL`
        )
        .run(row.dispatch_id, row.message_id).changes
      if (taken === 0) {
        continue
      }
      expired += 1
      const payload = safeJson(row.payload)
      const to = String(field(payload, 'to') ?? '')
      const subject = String(field(payload, 'subject') ?? 'Message')
      const conversation = db.peerMail.getPeerMailConversation(row.dispatch_id)
      auditChatSend({
        role: 'sender',
        path: 'hub-relay',
        host: conversation?.environment_id ?? 'unknown',
        target: to,
        route: 'hub',
        length: String(field(payload, 'body') ?? '').length,
        outcome: 'expired'
      })
      if (conversation?.role !== 'home') {
        continue
      }
      const stored = storePeerReply(runtime, db, conversation, `${row.message_id}_expired`, {
        senderLabel: 'Hub relay',
        fromAddress: to,
        subject: replySubject(subject),
        body: 'Expired: the computer that relays it did not pick it up in time. Nothing was sent.',
        threadId: row.message_id,
        replyTo: row.message_id,
        notice: { requestId: row.message_id }
      })
      if (stored) {
        runtime.parts.mail.notifyMessageArrived(stored.to_handle, stored.type)
      }
    }
  } catch (error) {
    console.warn('[overhedge] Expiring queued hub relays failed:', error)
  }
  return expired
}

/** After a queued relay: one sweep just past its deadline (unref'd, so it never keeps the process
 *  up). No fixed cadence: each queued send schedules the one check its own expiry needs, and every
 *  `agent.chatSendLimit` call sweeps too, so a restart before the deadline still settles it on the
 *  next send. */
export function scheduleQueuedHubRelayExpiry(
  runtime: OrcaRuntimeService,
  deadline: number,
  now: number = Date.now()
): void {
  const timer = setTimeout(
    () => expireQueuedHubRelays(runtime),
    Math.max(0, deadline - now) + 1_000
  )
  timer.unref?.()
}
