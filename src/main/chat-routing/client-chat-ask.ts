// Overhedge: server -> Mac chat delivery, the server's side. `send --on-client <computer> --to
// orca_session_id:...|term_...` mails a chat on a paired desktop. Upstream's `sendClientAsk` builds
// and queues the item as it does for a bot; this only decides which computer it goes to and
// whether it may (see requireClientForAsk), and expires what waited too long. See OVERHEDGE.md,
// "Server -> Mac chat delivery".
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import {
  requireListeningClient,
  type ClientAskListener
} from '../runtime/orchestration/federation/client-asks/client-ask-listeners'
import { CLIENT_ENVIRONMENT_PREFIX } from '../runtime/orchestration/federation/client-asks/client-ask-environment'
import { forgetPeerQuestionOut } from '../runtime/orchestration/federation/peer-mail/peer-questions-out'
import { peerMailLocalRecipient } from '../runtime/orchestration/federation/peer-mail/peer-mail-delivery'
import { resolveBareOrchestrationRecipient } from '../runtime/rpc/methods/orchestration/messaging/recipient-routing'
import {
  CLIENT_CHAT_QUEUE_TTL_MS,
  isClientChatTarget
} from '../../shared/chat-routing/client-chat-roster-contract'
import {
  clientChatRosterFor,
  rememberedClientChatRostersFor,
  type ClientChatRosterEntry
} from './client-chat-roster'
import { overhedgeGrants } from './overhedge-grants'

const NOTHING_SENT = { effectsApplied: false } as const

// Computers returned while away: their mail waits on this server for their next pull.
const awayClients = new WeakSet<ClientAskListener>()

function olderOrca(name: string, nothingDone: string): OrchestrationError {
  return new OrchestrationError(
    'invalid_argument',
    `${name}'s Orca can't take mail for its chats (it predates this route); only its bots take mail from here (--to bot:<name>). ${nothingDone}`,
    NOTHING_SENT
  )
}

function checkRoster(
  entry: ClientChatRosterEntry,
  to: string,
  away: boolean,
  nothingDone: string
): void {
  if (!entry.capable) {
    throw olderOrca(entry.name, nothingDone)
  }
  if (!entry.allowed) {
    throw new OrchestrationError(
      'forbidden',
      `${entry.name} doesn't let chats on this server message its chats. A person there allows it in Orca: Cmd+J, "Let chats on <this server> message chats here". ${nothingDone}`,
      NOTHING_SENT
    )
  }
  if (!entry.rows.some((row) => row.address === to)) {
    throw new OrchestrationError(
      'invalid_argument',
      `No open chat ${to} on ${entry.name}${away ? ' as of its last connection' : ''}; orca chat list shows its chats. ${nothingDone}`,
      NOTHING_SENT
    )
  }
}

/** The computer `--on-client` names, for upstream's `sendClientAsk`. A bot address goes through
 *  upstream's `requireListeningClient` unchanged. A chat address needs a computer that said, on its
 *  latest pull, that a person there allows this server and that the chat is open; while that
 *  computer is away (within CLIENT_CHAT_QUEUE_TTL_MS of its last pull) the mail is queued for it. */
export function requireClientForAsk(
  runtime: OrcaRuntimeService,
  selector: string,
  to: string,
  nothingDone: string,
  /** Upstream's team-share filter: the asking chat's bot, when it is one. */
  askingBotId: string | null = null
): ClientAskListener {
  // Hidden since 1.4.291 (overhedge-grants.ts): every address goes upstream's way, as on an old build.
  if (overhedgeGrants().hidden || !isClientChatTarget(to)) {
    return requireListeningClient(runtime, selector, nothingDone, askingBotId)
  }
  // After a restart nothing is armed yet: mail queued before it still expires.
  if (!expiryTimers.has(runtime)) {
    scheduleClientChatExpiry(runtime)
  }
  let live: ClientAskListener | null = null
  let offline: unknown = null
  try {
    live = requireListeningClient(runtime, selector, nothingDone, askingBotId)
  } catch (error) {
    if (!(error instanceof OrchestrationError) || error.code !== 'remote_runtime_unavailable') {
      throw error
    }
    offline = error
  }
  if (live) {
    const entry = clientChatRosterFor(runtime, live.deviceId, live.installationId)
    if (!entry) {
      throw olderOrca(live.name, nothingDone)
    }
    checkRoster(entry, to, false, nothingDone)
    return live
  }
  const remembered = rememberedClientChatRostersFor(runtime, selector)
  if (remembered.length > 1) {
    throw new OrchestrationError(
      'invalid_argument',
      `Two paired computers answer to ${selector}. ${nothingDone}`,
      NOTHING_SENT
    )
  }
  const [entry] = remembered
  if (!entry) {
    throw offline
  }
  checkRoster(entry, to, true, nothingDone)
  const away: ClientAskListener = {
    deviceId: entry.deviceId,
    installationId: entry.installationId,
    name: entry.name,
    fingerprint: entry.fingerprint,
    session: '',
    bots: [],
    seenAt: 0,
    powerGeneration: -1,
    pullId: -1
  }
  awayClients.add(away)
  armExpiryForNewMail(runtime)
  return away
}

/** The receipt's `queued` field when the computer is away: the mail waits here for it. */
export function clientChatQueuedReceipt(
  client: ClientAskListener,
  now: number = Date.now()
): { queued?: { reason: string; expiresAt: string } } {
  if (!awayClients.has(client)) {
    return {}
  }
  return {
    queued: {
      reason: `${client.name} isn't connected; delivered when it connects (it waits here for up to 24 hours).`,
      expiresAt: new Date(now + CLIENT_CHAT_QUEUE_TTL_MS).toISOString()
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Expiry
// ---------------------------------------------------------------------------------------------

// One deadline timer per runtime, armed for the oldest waiting chat mail and stopped once none
// waits: never a fixed cadence. At least a minute apart, so a row it can't settle never spins it.
const MIN_EXPIRY_DELAY_MS = 60_000
const expiryTimers = new WeakMap<
  OrcaRuntimeService,
  { at: number; timer: ReturnType<typeof setTimeout> }
>()

function armExpiry(runtime: OrcaRuntimeService, at: number, now: number): void {
  const armed = expiryTimers.get(runtime)
  if (armed && armed.at <= at) {
    return
  }
  if (armed) {
    clearTimeout(armed.timer)
  }
  const timer = setTimeout(
    () => {
      expiryTimers.delete(runtime)
      try {
        expireClientChatAsks(runtime)
        scheduleClientChatExpiry(runtime)
      } catch (error) {
        console.warn('[overhedge] Expiring queued chat mail failed:', error)
      }
    },
    Math.max(at - now, MIN_EXPIRY_DELAY_MS)
  )
  timer.unref?.()
  expiryTimers.set(runtime, { at, timer })
}

/** Arms the expiry for the oldest chat mail still waiting here, if any. */
export function scheduleClientChatExpiry(
  runtime: OrcaRuntimeService,
  now: number = Date.now()
): void {
  const oldest = oldestWaitingChatAsk(runtime.getOrchestrationDb())
  if (oldest !== null) {
    armExpiry(runtime, oldest + CLIENT_CHAT_QUEUE_TTL_MS, now)
  }
}

/** Mail just queued for an away computer: it expires one lifetime from now. */
function armExpiryForNewMail(runtime: OrcaRuntimeService, now: number = Date.now()): void {
  armExpiry(runtime, now + CLIENT_CHAT_QUEUE_TTL_MS, now)
}

const WAITING_SQL = `SELECT i.dispatch_id, i.message_id, i.payload, i.created_at
  FROM federation_relay_items i
  JOIN peer_mail_conversations c ON c.conversation_id = i.dispatch_id
  WHERE i.direction = 'to_worker' AND i.kind = 'client_ask' AND i.acked_at IS NULL
    AND c.role = 'home' AND c.environment_id LIKE ?1`

function sqliteTime(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Date.parse(`${value.replace(' ', 'T')}Z`) : Number.NaN
  return Number.isFinite(parsed) ? parsed : null
}

function oldestWaitingChatAsk(db: OrchestrationDb): number | null {
  for (const row of db.db
    .prepare(`${WAITING_SQL} ORDER BY i.created_at LIMIT 200`)
    .all(`${CLIENT_ENVIRONMENT_PREFIX}%`)) {
    if (chatTargetOf(String(row.payload))) {
      return sqliteTime(row.created_at)
    }
  }
  return null
}

type WaitingRow = {
  conversationId: string
  messageId: string
  payload: string
}

function waitingTooLong(db: OrchestrationDb, ttlMs: number): WaitingRow[] {
  const seconds = Math.max(0, Math.floor(ttlMs / 1000))
  return db.db
    .prepare(`${WAITING_SQL} AND i.created_at <= datetime('now', ?2)`)
    .all(`${CLIENT_ENVIRONMENT_PREFIX}%`, `-${seconds} seconds`)
    .map((row) => ({
      conversationId: String(row.dispatch_id),
      messageId: String(row.message_id),
      payload: String(row.payload)
    }))
}

function chatTargetOf(payload: string): string | null {
  try {
    const parsed: unknown = JSON.parse(payload)
    const to =
      parsed && typeof parsed === 'object' && 'to' in parsed && typeof parsed.to === 'string'
        ? parsed.to
        : undefined
    return isClientChatTarget(to) ? to : null
  } catch {
    return null
  }
}

/** Mail for a desktop's chat that waited past `ttlMs` is dropped, and its sender gets a notice in
 *  the same write. Bot asks are left alone (upstream never queues them for an away computer).
 *  Returns how many were dropped. */
export function expireClientChatAsks(
  runtime: OrcaRuntimeService,
  ttlMs: number = CLIENT_CHAT_QUEUE_TTL_MS
): number {
  const db = runtime.getOrchestrationDb()
  let dropped = 0
  for (const row of waitingTooLong(db, ttlMs)) {
    const to = chatTargetOf(row.payload)
    if (!to) {
      continue
    }
    const conversation = db.getPeerMailConversation(row.conversationId)
    const handle = conversation ? peerMailLocalRecipient(runtime, conversation) : ''
    const recipient = handle ? resolveBareOrchestrationRecipient({ runtime, db, handle }) : null
    // Acknowledged first, so the computer can no longer take it; then its sender is told once.
    const acked = db.db
      .prepare(
        `UPDATE federation_relay_items SET acked_at = datetime('now')
         WHERE dispatch_id = ? AND direction = 'to_worker' AND message_id = ? AND acked_at IS NULL`
      )
      .run(row.conversationId, row.messageId).changes
    if (acked === 0) {
      continue
    }
    dropped += 1
    forgetPeerQuestionOut(db, row.messageId)
    if (!handle) {
      continue
    }
    const told = db.insertMessage({
      from: 'orca',
      to: recipient?.ok ? recipient.to : handle,
      subject: 'Not delivered',
      body: `Your message ${row.messageId} to ${to} was not delivered: that computer did not connect to this Orca within 24 hours, so it was dropped. Send it again once it is connected (orca chat list shows it as connected).`,
      threadId: row.messageId,
      runId: recipient?.ok ? recipient.runId : undefined
    })
    runtime.notifyMessageArrived(told.to_handle, told.type)
  }
  return dropped
}
