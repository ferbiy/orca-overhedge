// Overhedge: the external inbox, durable external messages (Slack mentions a kit helper received)
// queued into one owner-approved chat. See OVERHEDGE.md, "External inbox" and
// decisions/external-inbox/api.md.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const EXTERNAL_INBOX_VERSION = 1
// `team`: a teammate's message through team access (OVERHEDGE.md, "Team orchestrators").
export const EXTERNAL_INBOX_SOURCES = ['slack', 'team'] as const
export type ExternalInboxSource = (typeof EXTERNAL_INBOX_SOURCES)[number]

/** Native chat agents whose routes are accepted; terminals and other agents are refused at route add. */
export const EXTERNAL_INBOX_ADAPTERS = ['claude', 'codex'] as const

export const EXTERNAL_INBOX_LIMITS = {
  /** Records in one enqueue request. */
  maxRecordsPerRequest: 100,
  /** One record's text, in Unicode code points (Slack's own message maximum). */
  maxTextChars: 40_000,
  /** Opaque source identifiers. */
  maxIdChars: 256,
  maxLabelChars: 128,
  /** The fixed window that starts with a route's first pending record and is never extended. */
  windowMs: 2_000,
  /** One sealed batch's rendered prompt in UTF-8 bytes, under the native chat's 256 KiB send limit
   *  (MAX_PROMPT_BYTES) with room for the JSON block wrapper. */
  batchBudgetBytes: 200 * 1024,
  /** Backpressure: past these, new intake is refused (retryable) before anything is accepted. */
  maxPendingRecordsPerRoute: 5_000,
  maxPendingBytesPerRoute: 64 * 1024 * 1024,
  /** Bodies of records whose turn finished are kept this long; ids and fingerprints stay forever. */
  finishedBodyRetentionMs: 30 * 24 * 60 * 60 * 1000
} as const

export const EXTERNAL_INBOX_METHODS = {
  capabilities: 'externalInbox.capabilities',
  principalAdd: 'externalInbox.principalAdd',
  principalRotate: 'externalInbox.principalRotate',
  routeAdd: 'externalInbox.routeAdd',
  routeRebind: 'externalInbox.routeRebind',
  routeRemove: 'externalInbox.routeRemove',
  routeList: 'externalInbox.routeList',
  enqueue: 'externalInbox.enqueue',
  status: 'externalInbox.status',
  // Team orchestrators (OVERHEDGE.md): host-user setup of the team access.
  teamChatSet: 'externalInbox.teamChatSet',
  teamChatRemove: 'externalInbox.teamChatRemove',
  teamHostKey: 'externalInbox.teamHostKey'
} as const

// Printable ASCII without spaces: Slack ids, timestamps and kit keys all fit; nothing can carry
// a control, bidi or newline character into the prompt or a log line.
const OPAQUE_ID = /^[\x21-\x7E]+$/
// Bidi controls, C0/C1 controls and line/paragraph separators.
const UNSAFE_LABEL = new RegExp(
  String.raw`[\u0000-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202E\u2066-\u2069]`
)
/** Slack's `<seconds>.<fraction>`; sorted exactly as decimal digits, never as a float. */
export const SLACK_TS = /^(\d{1,12})\.(\d{1,9})$/
const NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/
/** sha256 hex of a principal key (external-inbox-key.ts); the key itself never reaches the host on add. */
export const PRINCIPAL_KEY_HASH = /^[0-9a-f]{64}$/

const opaqueId = () => z.string().min(1).max(EXTERNAL_INBOX_LIMITS.maxIdChars).regex(OPAQUE_ID)
const slackTs = () => z.string().regex(SLACK_TS)

export const externalInboxNameSchema = lazyZodSchema(() => z.string().regex(NAME))

export const externalInboxAuthorSchema = lazyZodSchema(() =>
  z
    .object({
      user_id: opaqueId().optional(),
      bot_id: opaqueId().optional(),
      app_id: opaqueId().optional(),
      /** Shown beside the ids; the ids are what identify the author. */
      display_label: z
        .string()
        .min(1)
        .max(EXTERNAL_INBOX_LIMITS.maxLabelChars)
        .refine((value) => !UNSAFE_LABEL.test(value), 'control or bidi characters')
        .optional()
    })
    .strict()
    .refine((author) => Boolean(author.user_id || author.bot_id || author.app_id), {
      message: 'author needs user_id, bot_id or app_id'
    })
)

export const externalInboxRecordSchema = lazyZodSchema(() =>
  z
    .object({
      /** The helper's idempotency key for this observation (event-scoped). */
      external_id: opaqueId(),
      /** The canonical message version; several observations of one version are one record. */
      message_version_id: opaqueId(),
      source_event_id: opaqueId().optional(),
      team_id: opaqueId(),
      /** The app that received it (this orchestrator's bot), never the author. */
      receiving_app_id: opaqueId(),
      channel_id: opaqueId(),
      message_ts: slackTs(),
      version_ts: slackTs().optional(),
      thread_ts: slackTs().optional(),
      /** `edit`: a revision of message_ts; `delete`: a tombstone (text may be empty). */
      event: z.enum(['message', 'edit', 'delete']).optional(),
      author: externalInboxAuthorSchema,
      text: z.string().max(EXTERNAL_INBOX_LIMITS.maxTextChars * 2)
    })
    .strict()
    .refine((record) => [...record.text].length <= EXTERNAL_INBOX_LIMITS.maxTextChars, {
      message: `text is longer than ${EXTERNAL_INBOX_LIMITS.maxTextChars} characters`
    })
    .refine((record) => record.event === 'delete' || record.text.length > 0, {
      message: 'text is empty'
    })
)

export type ExternalInboxRecordInput = z.infer<typeof externalInboxRecordSchema>

export const externalInboxRequestSchema = lazyZodSchema(() =>
  z
    .object({
      version: z.literal(EXTERNAL_INBOX_VERSION),
      source: z.enum(EXTERNAL_INBOX_SOURCES),
      route_id: externalInboxNameSchema,
      route_generation: z.number().int().min(1),
      records: z
        .array(externalInboxRecordSchema)
        .min(1)
        .max(EXTERNAL_INBOX_LIMITS.maxRecordsPerRequest)
    })
    .strict()
)

export type ExternalInboxRequest = z.infer<typeof externalInboxRequestSchema>

/** Where one record stands. Acceptance is never "processed"; a finished turn is no proof that
 *  anything the message asked for was done. */
export type ExternalInboxRecordState =
  /** Committed; waiting for its window, or for the chat to be free. */
  | 'accepted_pending'
  /** Committed, but something only a person (or the chat's own state) can lift holds it. */
  | 'held'
  /** Its batch was admitted by the chat (as a turn, or as a card behind the running turn). */
  | 'submitted'
  | 'turn_started'
  | 'turn_finished'
  /** The chat refused its batch before any turn; it is kept and retried after a backoff. */
  | 'refused'
  /** Its route's chat was replaced, cleared, deleted or the route rebound; kept, not delivered. */
  | 'fenced'
  /** Orca cannot tell whether the chat took its batch; it is reconciled, never resent blindly. */
  | 'outcome_unknown'

export type ExternalInboxRecordStatus = {
  record_id: string
  external_ids: string[]
  message_version_id: string
  /** The route's local ingest sequence. */
  seq: number
  route_id: string
  target_generation: number
  state: ExternalInboxRecordState
  reason?: string
  batch_id?: string
  batch_seq?: number
  /** How the batch's turn ended, when it has: success, failure or cancellation. */
  turn_outcome?: string
  /** The body was pruned after the retention period; ids and fingerprints remain. */
  body_pruned?: true
}

export type ExternalInboxRecordDisposition = 'accepted' | 'duplicate' | 'alias'

export type ExternalInboxEnqueueResult =
  | {
      status: 'accepted'
      receipt_id: string
      /** True when this exact request was accepted before: the original receipt. */
      replayed: boolean
      route_id: string
      route_generation: number
      records: {
        external_id: string
        record_id: string
        seq: number
        disposition: ExternalInboxRecordDisposition
      }[]
    }
  | {
      status: 'refused'
      code: ExternalInboxRefusalCode
      message: string
      retryable: boolean
      index?: number
    }

export const EXTERNAL_INBOX_REFUSAL_CODES = [
  'invalid_request',
  'unauthorized',
  'route_unknown',
  'route_removed',
  'route_fenced',
  'stale_generation',
  'source_mismatch',
  'external_id_conflict',
  'message_version_conflict',
  'backpressure',
  'storage_unavailable',
  'caller_refused'
] as const
export type ExternalInboxRefusalCode = (typeof EXTERNAL_INBOX_REFUSAL_CODES)[number]

export type ExternalInboxStatusResult = {
  route_id: string
  route_generation: number
  route_state: 'active' | 'fenced' | 'removed'
  route_reason?: string
  receipt_id?: string
  records: ExternalInboxRecordStatus[]
  /** Asked external ids this route has never accepted. */
  unknown_external_ids: string[]
}

export type ExternalInboxCapabilities = {
  version: number
  methods: string[]
  sources: string[]
  adapters: string[]
  limits: typeof EXTERNAL_INBOX_LIMITS
  /** Phase 1: a route reaches a chat on this host only. */
  cross_host: false
  states: ExternalInboxRecordState[]
}

export type ExternalInboxRouteView = {
  route_id: string
  principal: string
  source: string
  generation: number
  state: 'active' | 'fenced' | 'removed'
  reason?: string
  chat: {
    label: string
    orca_session_id: string
    session_id: string
    agent: string
    workspace: string | null
    host: string
  }
  pending: number
}
