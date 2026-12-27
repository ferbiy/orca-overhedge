// Overhedge: a teammate's messages to one orchestrator. Sending goes through the external inbox
// (its key check, dedup, window and queue delivery), signed by the sender's team principal; the
// thread is that person's own messages on that route and the replies of the turns they started.
// See OVERHEDGE.md, "Team orchestrators".
import {
  isExcludedTeamChat,
  TEAM_LIMITS,
  TEAM_SOURCE,
  type TeamSendResult,
  type TeamThread,
  type TeamThreadMessage
} from '../../../shared/overhedge-team/team-contract'
import type {
  ExternalInboxEnqueueResult,
  ExternalInboxRequest
} from '../../../shared/chat-routing/external-inbox-contract'
import type { ExternalInboxDb } from '../external-inbox/external-inbox-db'
import { readRoute, type RouteRow } from '../external-inbox/external-inbox-routes'
import type { TeamAccessGrant } from './team-access-auth'

export type TeamReplyTarget = { sessionId: string; operationId: string; batchId: string }

export type TeamReplyPort = {
  /** The last agent message of the turn this batch started, or null while there is none. */
  replyOf(target: TeamReplyTarget): Promise<{ text: string; at: number | null } | null>
}

/** The route, if this person may use it: theirs, not removed, not maestro. */
export function teamRouteFor(
  db: ExternalInboxDb,
  grant: TeamAccessGrant,
  routeId: string
): RouteRow | null {
  const route = readRoute(db, routeId)
  if (
    !route ||
    route.principal !== grant.principal ||
    route.state === 'removed' ||
    isExcludedTeamChat(route.chat_label)
  ) {
    return null
  }
  return route
}

/** Per person, per minute; in memory (a restart forgets it, which only loosens it briefly). */
export class TeamSendLimiter {
  private readonly sent = new Map<string, number[]>()

  allow(principal: string, now: number): boolean {
    const recent = (this.sent.get(principal) ?? []).filter((at) => now - at < 60_000)
    if (recent.length >= TEAM_LIMITS.sendsPerMinute) {
      this.sent.set(principal, recent)
      return false
    }
    recent.push(now)
    this.sent.set(principal, recent)
    return true
  }
}

/** Slack-shaped timestamp of `now` (the inbox orders records by it). */
function tsOf(now: number): string {
  return `${Math.floor(now / 1000)}.${String(now % 1000).padStart(3, '0')}000`
}

export function teamEnqueueRequest(input: {
  route: RouteRow
  grant: TeamAccessGrant
  text: string
  clientMessageId: string
  now: number
}): ExternalInboxRequest {
  const id = `team:${input.grant.principal}:${input.clientMessageId}`
  return {
    version: 1,
    source: TEAM_SOURCE,
    route_id: input.route.route_id,
    route_generation: input.route.generation,
    records: [
      {
        external_id: id,
        message_version_id: id,
        team_id: 'orca-team',
        receiving_app_id: 'orca',
        channel_id: input.route.route_id,
        message_ts: tsOf(input.now),
        author: {
          user_id: input.grant.person,
          display_label: `${input.grant.person} via team access`
        },
        text: input.text
      }
    ]
  }
}

export function sendTeamMessage(input: {
  db: ExternalInboxDb
  enqueue: (request: ExternalInboxRequest) => ExternalInboxEnqueueResult
  grant: TeamAccessGrant
  limiter: TeamSendLimiter
  routeId: string
  text: string
  clientMessageId: string
  now: number
}): TeamSendResult {
  const route = teamRouteFor(input.db, input.grant, input.routeId)
  if (!route) {
    return { ok: false, code: 'not_found', message: 'No such orchestrator for your team access.' }
  }
  if (route.state !== 'active') {
    return {
      ok: false,
      code: 'unavailable',
      message: 'This orchestrator was cleared or replaced; its owner must set it up again.'
    }
  }
  const text = input.text.trim()
  if (!text || [...text].length > TEAM_LIMITS.maxMessageChars) {
    return {
      ok: false,
      code: 'invalid_message',
      message: `A message is 1 to ${TEAM_LIMITS.maxMessageChars} characters.`
    }
  }
  if (!input.limiter.allow(input.grant.principal, input.now)) {
    return { ok: false, code: 'rate_limited', message: 'Too many messages; wait a minute.' }
  }
  const result = input.enqueue(
    teamEnqueueRequest({
      route,
      grant: input.grant,
      text,
      clientMessageId: input.clientMessageId,
      now: input.now
    })
  )
  if (result.status !== 'accepted') {
    return { ok: false, code: result.code, message: result.message }
  }
  const record = result.records[0]
  return {
    ok: true,
    id: record?.record_id ?? '',
    duplicate: result.replayed || record?.disposition !== 'accepted'
  }
}

type ThreadRow = {
  record_id: string
  text: string | null
  accepted_at: number
  state: string
  batch_id: string | null
  turn_state: string | null
  session_id: string | null
  operation_id: string | null
}

function stateOf(row: ThreadRow): TeamThreadMessage['state'] {
  if (row.state === 'fenced' || row.turn_state === 'fenced' || row.turn_state === 'returned') {
    return 'not_delivered'
  }
  if (row.turn_state === 'turn_finished' || row.turn_state === 'unproven') {
    return 'answered'
  }
  if (row.turn_state === 'turn_started' || row.turn_state === 'submitted') {
    return 'delivered'
  }
  return 'waiting'
}

function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text
}

export async function readTeamThread(input: {
  db: ExternalInboxDb
  grant: TeamAccessGrant
  routeId: string
  replies: TeamReplyPort
}): Promise<TeamThread | null> {
  const route = teamRouteFor(input.db, input.grant, input.routeId)
  if (!route) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const rows = input.db
    .prepare(
      `SELECT r.record_id, r.text, r.accepted_at, r.state, r.batch_id, b.turn_state, b.session_id,
         b.operation_id
       FROM records r LEFT JOIN batches b ON b.batch_id = r.batch_id
       WHERE r.route_id = ? AND r.principal = ?
       ORDER BY r.seq DESC LIMIT ?`
    )
    .all(route.route_id, input.grant.principal, TEAM_LIMITS.maxThreadMessages) as ThreadRow[]
  const messages: TeamThreadMessage[] = []
  for (const row of rows.toReversed()) {
    const state = stateOf(row)
    const reply =
      state === 'answered' && row.batch_id && row.session_id && row.operation_id
        ? await input.replies
            .replyOf({
              sessionId: row.session_id,
              operationId: row.operation_id,
              batchId: row.batch_id
            })
            .catch(() => null)
        : null
    messages.push({
      id: row.record_id,
      text: row.text ?? '',
      at: row.accepted_at,
      state,
      reply: reply ? { text: cut(reply.text, TEAM_LIMITS.maxReplyChars), at: reply.at } : null
    })
  }
  return { routeId: route.route_id, messages }
}
