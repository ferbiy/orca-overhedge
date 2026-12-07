// Overhedge: external inbox intake checks that need no write: conflicts, duplicates, aliases, size
// and backpressure, decided for a whole request before anything is kept. See OVERHEDGE.md,
// "External inbox".
import {
  EXTERNAL_INBOX_LIMITS,
  type ExternalInboxEnqueueResult,
  type ExternalInboxRecordInput,
  type ExternalInboxRefusalCode
} from '../../../shared/chat-routing/external-inbox-contract'
import {
  EXTERNAL_BATCH_WRAPPER_BYTES,
  externalRecordBytes
} from '../../../shared/chat-routing/external-inbox-render'
import type { ExternalInboxDb } from './external-inbox-db'
import { contentFingerprint, payloadFingerprint } from './external-inbox-keys'
import type { RouteRow } from './external-inbox-routes'

export type Refused = Extract<ExternalInboxEnqueueResult, { status: 'refused' }>

export function refusal(
  code: ExternalInboxRefusalCode,
  message: string,
  extra: { retryable?: boolean; index?: number } = {}
): Refused {
  return {
    status: 'refused',
    code,
    message: `${message} Nothing was accepted.`,
    retryable: extra.retryable ?? false,
    ...(extra.index !== undefined ? { index: extra.index } : {})
  }
}

/** A record's fields apart from its text, as stored beside it. */
export type StoredRecordMeta = Omit<
  ExternalInboxRecordInput,
  'text' | 'external_id' | 'source_event_id'
> & {
  event: 'message' | 'edit' | 'delete'
}

export type Planned =
  | {
      kind: 'new'
      index: number
      record: ExternalInboxRecordInput
      payloadFp: string
      contentFp: string
    }
  | { kind: 'seen'; index: number; externalId: string; recordId: string; disposition: 'duplicate' }
  | {
      kind: 'alias'
      index: number
      record: ExternalInboxRecordInput
      payloadFp: string
      recordId: string
    }

export function metaOf(record: ExternalInboxRecordInput): StoredRecordMeta {
  const { text: _text, external_id: _external, source_event_id: _event, ...meta } = record
  return { ...meta, event: record.event ?? 'message' }
}

/** Would this record, alone, fit one batch prompt once escaped? */
function fitsOnePrompt(record: ExternalInboxRecordInput): boolean {
  const size = externalRecordBytes({
    record_id: 'xr_000000000000000000000000',
    seq: Number.MAX_SAFE_INTEGER,
    external_ids: [record.external_id],
    ...metaOf(record),
    text: record.text
  })
  return size + EXTERNAL_BATCH_WRAPPER_BYTES <= EXTERNAL_INBOX_LIMITS.batchBudgetBytes
}

/** Every check that needs no write; null when the request may be committed. */
export function plan(
  db: ExternalInboxDb,
  route: RouteRow,
  source: string,
  records: readonly ExternalInboxRecordInput[]
): Planned[] | Refused {
  const planned: Planned[] = []
  const inRequest = new Map<string, string>()
  const versionsInRequest = new Map<string, string>()
  const lookup = db.prepare(
    'SELECT record_id, payload_fp FROM observations WHERE principal = ? AND source = ? AND route_id = ? AND external_id = ?'
  )
  const versionLookup = db.prepare(
    'SELECT record_id, content_fp FROM records WHERE principal = ? AND source = ? AND route_id = ? AND message_version_id = ?'
  )
  for (const [index, record] of records.entries()) {
    const payloadFp = payloadFingerprint(record)
    const contentFp = contentFingerprint(record)
    const earlier = inRequest.get(record.external_id)
    if (earlier !== undefined) {
      if (earlier !== payloadFp) {
        return refusal(
          'external_id_conflict',
          `Record ${index} reuses external_id ${record.external_id} with other content in this request.`,
          { index }
        )
      }
      continue
    }
    inRequest.set(record.external_id, payloadFp)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const seen = lookup.get(route.principal, source, route.route_id, record.external_id) as
      | { record_id: string; payload_fp: string }
      | undefined
    if (seen) {
      if (seen.payload_fp !== payloadFp) {
        return refusal(
          'external_id_conflict',
          `external_id ${record.external_id} was accepted before with other content.`,
          { index }
        )
      }
      planned.push({
        kind: 'seen',
        index,
        externalId: record.external_id,
        recordId: seen.record_id,
        disposition: 'duplicate'
      })
      continue
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const version = versionLookup.get(
      route.principal,
      source,
      route.route_id,
      record.message_version_id
    ) as { record_id: string; content_fp: string } | undefined
    const versionInRequest = versionsInRequest.get(record.message_version_id)
    if (version || versionInRequest !== undefined) {
      if ((version?.content_fp ?? versionInRequest) !== contentFp) {
        return refusal(
          'message_version_conflict',
          `message_version_id ${record.message_version_id} was accepted with other content.`,
          { index }
        )
      }
      planned.push({ kind: 'alias', index, record, payloadFp, recordId: version?.record_id ?? '' })
      continue
    }
    if (!fitsOnePrompt(record)) {
      return refusal(
        'invalid_request',
        `Record ${index} is too large for one chat prompt once escaped.`,
        { index }
      )
    }
    versionsInRequest.set(record.message_version_id, contentFp)
    planned.push({ kind: 'new', index, record, payloadFp, contentFp })
  }
  return planned
}

export function backpressure(
  db: ExternalInboxDb,
  routeId: string,
  adding: readonly Planned[]
): Refused | null {
  const newOnes = adding.filter((entry) => entry.kind === 'new')
  if (newOnes.length === 0) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const row = db
    .prepare(
      "SELECT COUNT(*) AS n, COALESCE(SUM(text_bytes), 0) AS bytes FROM records WHERE route_id = ? AND state = 'pending'"
    )
    .get(routeId) as { n: number; bytes: number }
  const bytes = newOnes.reduce((sum, entry) => sum + Buffer.byteLength(entry.record.text), 0)
  if (
    Number(row.n) + newOnes.length > EXTERNAL_INBOX_LIMITS.maxPendingRecordsPerRoute ||
    Number(row.bytes) + bytes > EXTERNAL_INBOX_LIMITS.maxPendingBytesPerRoute
  ) {
    return refusal(
      'backpressure',
      `Route ${routeId} holds too much undelivered input; retry later.`,
      { retryable: true }
    )
  }
  return null
}
