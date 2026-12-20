// Overhedge: external inbox intake. One request is checked whole, then committed in one transaction
// (records, observations, sequence and receipt) before anything is acknowledged; any conflict
// refuses the whole request and nothing is kept. See OVERHEDGE.md, "External inbox".
import type {
  ExternalInboxEnqueueResult,
  ExternalInboxRecordDisposition,
  ExternalInboxRequest
} from '../../../shared/chat-routing/external-inbox-contract'
import { slackTsKey } from '../../../shared/chat-routing/external-inbox-render'
import { inTransaction, type ExternalInboxDb } from './external-inbox-db'
import { newRecordId, payloadFingerprint, receiptIdOf } from './external-inbox-keys'
import { readRoute, type RouteRow } from './external-inbox-routes'
import { backpressure, metaOf, plan, refusal, type Planned } from './external-inbox-intake-plan'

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
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const stored = db
      .prepare('SELECT result_json FROM receipts WHERE receipt_id = ?')
      .get(receiptId) as { result_json: string } | undefined
    if (stored) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the inbox wrote this JSON itself, from this type, in the same file.
      return {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the inbox wrote this JSON itself, from this type, in the same file.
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
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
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
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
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
