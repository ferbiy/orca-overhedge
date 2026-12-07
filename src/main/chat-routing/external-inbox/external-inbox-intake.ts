// Overhedge: external inbox intake. One request is checked whole, then committed in one transaction
// (records, observations, sequence and receipt) before anything is acknowledged; any conflict
// refuses the whole request and nothing is kept. See OVERHEDGE.md, "External inbox".
import {
  EXTERNAL_INBOX_LIMITS,
  type ExternalInboxEnqueueResult,
  type ExternalInboxRecordDisposition,
  type ExternalInboxRecordInput,
  type ExternalInboxRefusalCode,
  type ExternalInboxRequest
} from '../../../shared/chat-routing/external-inbox-contract'
import {
  EXTERNAL_BATCH_WRAPPER_BYTES,
  externalRecordBytes,
  slackTsKey
} from '../../../shared/chat-routing/external-inbox-render'
import { inTransaction, type ExternalInboxDb } from './external-inbox-db'
import {
  contentFingerprint,
  newRecordId,
  payloadFingerprint,
  receiptIdOf
} from './external-inbox-keys'
import { readRoute, type RouteRow } from './external-inbox-routes'

type Refused = Extract<ExternalInboxEnqueueResult, { status: 'refused' }>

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

type Planned =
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

function metaOf(record: ExternalInboxRecordInput): StoredRecordMeta {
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
function plan(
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

function backpressure(
  db: ExternalInboxDb,
  routeId: string,
  adding: readonly Planned[]
): Refused | null {
  const newOnes = adding.filter((entry) => entry.kind === 'new')
  if (newOnes.length === 0) {
    return null
  }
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

/** Commit-before-acknowledge intake for one authenticated request on its route. */
export function enqueueExternalRecords(
  db: ExternalInboxDb,
  input: { principal: string; request: ExternalInboxRequest },
  now: number
): ExternalInboxEnqueueResult {
  const { request } = input
  return inTransaction(db, (): ExternalInboxEnqueueResult => {
    const route = readRoute(db, request.route_id)
    if (!route || route.principal !== input.principal) {
      return refusal('route_unknown', `No route ${request.route_id} for this principal.`)
    }
    if (route.state === 'removed') {
      return refusal('route_removed', `Route ${request.route_id} was removed.`)
    }
    if (route.state === 'fenced') {
      // Its chat was replaced, cleared or deleted: only the owner's rebind (a new generation) reopens it.
      return refusal(
        'route_fenced',
        `Route ${request.route_id} is fenced (${route.reason ?? 'chat changed'}); the owner must rebind it.`
      )
    }
    if (route.generation !== request.route_generation) {
      return refusal(
        'stale_generation',
        `Route ${request.route_id} is at generation ${route.generation}, not ${request.route_generation}.`
      )
    }
    const receiptId = receiptIdOf({
      principal: input.principal,
      source: request.source,
      routeId: route.route_id,
      generation: route.generation,
      observations: request.records.map((record) => ({
        externalId: record.external_id,
        payloadFp: payloadFingerprint(record)
      }))
    })
    const stored = db
      .prepare('SELECT result_json FROM receipts WHERE receipt_id = ?')
      .get(receiptId) as { result_json: string } | undefined
    if (stored) {
      return {
        ...(JSON.parse(stored.result_json) as ExternalInboxEnqueueResult),
        replayed: true
      } as ExternalInboxEnqueueResult
    }
    const planned = plan(db, route, request.source, request.records)
    if (!Array.isArray(planned)) {
      return planned
    }
    const pressure = backpressure(db, route.route_id, planned)
    if (pressure) {
      return pressure
    }
    const out = commit(db, route, request.source, planned, now)
    const result: ExternalInboxEnqueueResult = {
      status: 'accepted',
      receipt_id: receiptId,
      replayed: false,
      route_id: route.route_id,
      route_generation: route.generation,
      records: out
    }
    db.prepare(
      'INSERT INTO receipts (receipt_id, route_id, principal, generation, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(receiptId, route.route_id, input.principal, route.generation, JSON.stringify(result), now)
    return result
  })
}

function commit(
  db: ExternalInboxDb,
  route: RouteRow,
  source: string,
  planned: readonly Planned[],
  now: number
): Extract<ExternalInboxEnqueueResult, { status: 'accepted' }>['records'] {
  let seq = route.next_seq
  const out: Extract<ExternalInboxEnqueueResult, { status: 'accepted' }>['records'] = []
  const seqOf = db.prepare('SELECT seq FROM records WHERE record_id = ?')
  const observe = db.prepare(
    `INSERT INTO observations (principal, source, route_id, external_id, record_id, payload_fp, source_event_id, observed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const versionIds = new Map<string, string>()
  let added = 0
  for (const entry of planned) {
    if (entry.kind === 'seen') {
      const row = seqOf.get(entry.recordId) as { seq: number }
      out.push({
        external_id: entry.externalId,
        record_id: entry.recordId,
        seq: Number(row.seq),
        disposition: 'duplicate'
      })
      continue
    }
    let recordId: string
    let disposition: ExternalInboxRecordDisposition
    if (entry.kind === 'new') {
      recordId = newRecordId()
      disposition = 'accepted'
      db.prepare(
        `INSERT INTO records (record_id, route_id, principal, source, generation, seq, message_version_id,
          content_fp, meta_json, text, text_bytes, state, accepted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      ).run(
        recordId,
        route.route_id,
        route.principal,
        source,
        route.generation,
        seq,
        entry.record.message_version_id,
        entry.contentFp,
        JSON.stringify({ ...metaOf(entry.record), ts_key: slackTsKey(entry.record.message_ts) }),
        entry.record.text,
        Buffer.byteLength(entry.record.text),
        now
      )
      versionIds.set(entry.record.message_version_id, recordId)
      seq += 1
      added += 1
    } else {
      recordId = entry.recordId || versionIds.get(entry.record.message_version_id)!
      disposition = 'alias'
    }
    observe.run(
      route.principal,
      source,
      route.route_id,
      entry.record.external_id,
      recordId,
      entry.payloadFp,
      entry.record.source_event_id ?? null,
      now
    )
    const row = seqOf.get(recordId) as { seq: number }
    out.push({
      external_id: entry.record.external_id,
      record_id: recordId,
      seq: Number(row.seq),
      disposition
    })
  }
  if (added > 0) {
    // The window starts with the first pending record and is never moved by later ones.
    db.prepare(
      'UPDATE routes SET next_seq = ?, window_started_at = COALESCE(window_started_at, ?), updated_at = ? WHERE route_id = ?'
    ).run(seq, now, now, route.route_id)
  }
  return out
}
