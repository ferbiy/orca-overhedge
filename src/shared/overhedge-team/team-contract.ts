// Overhedge: team orchestrators. A teammate's Orca holds a "team server" entry (a team access key,
// an external inbox principal of source `team`) that can do only two things on the shared server:
// read the status of the project orchestrators routed to it, and message them through the external
// inbox. See OVERHEDGE.md, "Team orchestrators".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

/** The only methods a team access connection may call; anything else is refused. */
export const TEAM_ACCESS_METHODS = {
  status: 'overhedgeTeam.status',
  thread: 'overhedgeTeam.thread',
  send: 'overhedgeTeam.send'
} as const

export const TEAM_PRINCIPAL_PREFIX = 'team-'
export const TEAM_SOURCE = 'team'

/** maestro is never reachable with a team key, whatever routes exist. */
export function isExcludedTeamChat(label: string | null | undefined): boolean {
  return (label ?? '').trim().toLowerCase() === 'maestro'
}

/** `team-alice` -> `alice`; null for a principal that is not a team member's. */
export function teamPersonOf(principal: string): string | null {
  return principal.startsWith(TEAM_PRINCIPAL_PREFIX) &&
    principal.length > TEAM_PRINCIPAL_PREFIX.length
    ? principal.slice(TEAM_PRINCIPAL_PREFIX.length)
    : null
}

/** Who a team key signed in as; carried on the socket's authenticated device. */
export type TeamAccessGrant = { principal: string; person: string }

export const TEAM_LIMITS = {
  maxMessageChars: 8_000,
  /** Messages one person may send per minute, across all orchestrators. */
  sendsPerMinute: 12,
  maxThreadMessages: 30,
  maxReplyChars: 8_000,
  maxLineChars: 200,
  maxDecisions: 10,
  maxScheduled: 5,
  /** Teammate messages to your own orchestrators listed for the owner notification. */
  maxForYou: 20,
  forYouWindowMs: 7 * 24 * 60 * 60 * 1000
} as const

/** What a team access file holds: written once by the host user's setup, handed to one person. */
export const TeamAccessFileSchema = lazyZodSchema(() =>
  z.object({
    v: z.literal(1),
    kind: z.literal('orca-team-access'),
    /** The shared server's name as people know it. */
    server: z.string().min(1).max(128),
    person: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,57}$/),
    /** The server's Orca WebSocket endpoint (ws:// or wss://), reachable from teammates. */
    endpoint: z
      .string()
      .min(1)
      .max(512)
      .regex(/^wss?:\/\//),
    hostPublicKeyB64: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
    key: z.string().regex(/^oxk_[A-Za-z0-9_-]{20,}$/)
  })
)
export type TeamAccessFile = z.infer<typeof TeamAccessFileSchema>

export type TeamWork = {
  /** Where the line comes from: the coordinator's orchestration run, or its last summary line. */
  source: 'orchestration' | 'summary'
  text: string
}

/** One routed orchestrator as a teammate sees it. Nothing else of the chat is ever sent. */
export type TeamOrchestratorStatus = {
  routeId: string
  chat: string
  project: string | null
  owner: string | null
  /** `unavailable`: the chat was cleared, replaced or moved; the host user must rebind. */
  state: 'active' | 'unavailable'
  lastActivityAt: number | null
  turnRunning: boolean
  work: TeamWork | null
  /** Open `[!DECISION]` questions waiting for the owner, question text only. */
  openDecisions: string[]
  /** What the orchestrator published in `[!SCHEDULED]` blocks (restarts, releases). */
  scheduled: string[]
}

/** A teammate's message to one of your own orchestrators (for the owner notification). */
export type TeamMessageForYou = {
  id: string
  routeId: string
  chat: string
  from: string
  at: number
  preview: string
}

export type TeamStatus = {
  you: string
  generatedAt: number
  orchestrators: TeamOrchestratorStatus[]
  forYou: TeamMessageForYou[]
}

export type TeamThreadMessage = {
  id: string
  text: string
  at: number
  /** waiting: queued for the chat; delivered: in the chat's turn; answered: that turn ended;
   *  not_delivered: the chat changed before it could take it. */
  state: 'waiting' | 'delivered' | 'answered' | 'not_delivered'
  reply: { text: string; at: number | null } | null
}

export type TeamThread = { routeId: string; messages: TeamThreadMessage[] }

export type TeamSendResult =
  | { ok: true; id: string; duplicate: boolean }
  | { ok: false; code: string; message: string }

export const TeamStatusParams = lazyZodSchema(() => z.object({}))
export const TeamThreadParams = lazyZodSchema(() =>
  z.object({ routeId: z.string().min(1).max(64) })
)
export const TeamSendParams = lazyZodSchema(() =>
  z.object({
    routeId: z.string().min(1).max(64),
    text: z
      .string()
      .min(1)
      .max(TEAM_LIMITS.maxMessageChars * 2),
    /** The sender's idempotency key: the same id is one message, however often it is retried. */
    clientMessageId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/)
  })
)
