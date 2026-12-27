// Overhedge: external inbox fingerprints, ids and principal keys. See OVERHEDGE.md, "External inbox".
import { createHash, randomBytes } from 'node:crypto'
import type { ExternalInboxRecordInput } from '../../../shared/chat-routing/external-inbox-contract'

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** JSON with keys sorted at every level, so equal content always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** The whole observation as the helper sent it: what one external_id must always carry. */
export function payloadFingerprint(record: ExternalInboxRecordInput): string {
  return sha256(canonicalJson(record))
}

/** The message version itself: transport ids (the observation's external_id and event id) left
 *  out, so one message seen through several subscriptions is one record. */
export function contentFingerprint(record: ExternalInboxRecordInput): string {
  const { external_id: _external, source_event_id: _event, ...content } = record
  return sha256(canonicalJson({ ...content, event: content.event ?? 'message' }))
}

/** One stable id per exact request (principal, route, generation and every observation). */
export function receiptIdOf(input: {
  principal: string
  source: string
  routeId: string
  generation: number
  observations: readonly { externalId: string; payloadFp: string }[]
}): string {
  const members = input.observations
    .map((entry) => `${entry.externalId}\n${entry.payloadFp}`)
    .sort()
  return `xrc_${sha256(canonicalJson([input.principal, input.source, input.routeId, input.generation, members])).slice(0, 32)}`
}

export function newRecordId(): string {
  return `xr_${randomBytes(12).toString('hex')}`
}

export function newBatchId(): string {
  return `xb_${randomBytes(12).toString('hex')}`
}

export function newNonce(): string {
  return randomBytes(9).toString('hex')
}
