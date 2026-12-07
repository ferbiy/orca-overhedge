// Overhedge: external inbox intake: commit before acknowledge, dedup, conflicts, scoping and
// backpressure, on a real inbox file. See OVERHEDGE.md, "External inbox".
import { afterEach, describe, expect, it, onTestFinished } from 'vitest'
import { EXTERNAL_INBOX_LIMITS } from '../../../shared/chat-routing/external-inbox-contract'
import { newPrincipalKey, principalKeyHash } from '../../../shared/chat-routing/external-inbox-key'
import {
  BINDING,
  createInboxRig,
  request,
  slackRecord,
  type Rig
} from './external-inbox.test-fixture'

let rig: Rig
afterEach(() => {
  rig?.dispose()
})

function accepted(result: ReturnType<Rig['service']['enqueue']>) {
  if (result.status !== 'accepted') {
    throw new Error(`refused: ${result.code}`)
  }
  return result
}

describe('external inbox intake', () => {
  it('commits before it answers: a reopened file holds every accepted record', () => {
    rig = createInboxRig()
    const first = accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(1), slackRecord(2)]), key: rig.key })
    )
    expect(first.records.map((entry) => [entry.seq, entry.disposition])).toEqual([
      [1, 'accepted'],
      [2, 'accepted']
    ])
    rig.reopen()
    // The same request again (a lost response): the original receipt, nothing new.
    const again = accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(1), slackRecord(2)]), key: rig.key })
    )
    expect(again).toEqual({ ...first, replayed: true })
    const next = accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(3)]), key: rig.key })
    )
    expect(next.records[0]!.seq).toBe(3)
    expect(rig.service.listRoutes()[0]!.pending).toBe(3)
  })

  it('a retried event is a duplicate; the same version under a new event id is an alias', () => {
    rig = createInboxRig()
    const one = accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(1)]), key: rig.key })
    )
    const retried = accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(1), slackRecord(2)]), key: rig.key })
    )
    expect(retried.records.map((entry) => entry.disposition)).toEqual(['duplicate', 'accepted'])
    const alias = accepted(
      rig.service.enqueue({
        request: request(rig, [
          slackRecord(1, { external_id: 'T1:A1:Ev1-redelivered:maestro', source_event_id: 'Ev1b' })
        ]),
        key: rig.key
      })
    )
    expect(alias.records[0]).toMatchObject({
      disposition: 'alias',
      record_id: one.records[0]!.record_id,
      seq: 1
    })
    expect(rig.service.listRoutes()[0]!.pending).toBe(2)
  })

  it('refuses conflicts whole: nothing of the request is kept', () => {
    rig = createInboxRig()
    accepted(rig.service.enqueue({ request: request(rig, [slackRecord(1)]), key: rig.key }))
    for (const [records, code, index] of [
      [[slackRecord(5), slackRecord(1, { text: 'changed' })], 'external_id_conflict', 1],
      [
        [slackRecord(6), slackRecord(1, { external_id: 'other', text: 'changed' })],
        'message_version_conflict',
        1
      ],
      [[slackRecord(7), slackRecord(7, { text: 'twin' })], 'external_id_conflict', 1]
    ] as const) {
      const result = rig.service.enqueue({ request: request(rig, [...records]), key: rig.key })
      expect(result).toMatchObject({ status: 'refused', code, index, retryable: false })
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
      expect((result as { message: string }).message).toContain('Nothing was accepted.')
    }
    expect(rig.service.listRoutes()[0]!.pending).toBe(1)
    // A version id is scoped by principal, source and route: the same id elsewhere is new.
    rig.service.addRoute({ routeId: 'other-route', principal: 'kit', binding: BINDING })
    const elsewhere = accepted(
      rig.service.enqueue({
        request: {
          ...request(rig, [slackRecord(1, { text: 'other chat' })]),
          route_id: 'other-route'
        },
        key: rig.key
      })
    )
    expect(elsewhere.records[0]!.disposition).toBe('accepted')
  })

  it('answers one way for a wrong key and an unknown route, and scopes keys to their principal', () => {
    rig = createInboxRig()
    const stranger = newPrincipalKey()
    rig.service.addPrincipal({
      principal: 'other',
      source: 'slack',
      keyHash: principalKeyHash(stranger)
    })
    for (const [req, key] of [
      [request(rig, [slackRecord(1)]), 'oxk_wrong'],
      [{ ...request(rig, [slackRecord(1)]), route_id: 'no-such-route' }, rig.key],
      [request(rig, [slackRecord(1)]), stranger]
    ] as const) {
      const result = rig.service.enqueue({ request: req, key })
      expect(result).toMatchObject({ status: 'refused', code: 'unauthorized' })
      expect(JSON.stringify(result)).not.toContain('maestro')
    }
    expect(rig.service.listRoutes()[0]!.pending).toBe(0)
  })

  it('refuses a stale generation, a fenced route and a removed route', async () => {
    rig = createInboxRig()
    rig.service.rebindRoute({
      routeId: rig.routeId,
      binding: { ...BINDING, sessionId: 'session-2' },
      carry: false
    })
    expect(
      rig.service.enqueue({ request: request(rig, [slackRecord(1)], 1), key: rig.key })
    ).toMatchObject({
      code: 'stale_generation'
    })
    accepted(rig.service.enqueue({ request: request(rig, [slackRecord(1)], 2), key: rig.key }))
    rig.chat.binding_ = { kind: 'fenced', reason: 'chat_deleted' }
    rig.clock.advance(EXTERNAL_INBOX_LIMITS.windowMs)
    await rig.service.delivery.runOnce()
    expect(
      rig.service.enqueue({ request: request(rig, [slackRecord(2)], 2), key: rig.key })
    ).toMatchObject({
      code: 'route_fenced'
    })
    rig.service.removeRoute(rig.routeId)
    expect(
      rig.service.enqueue({ request: request(rig, [slackRecord(2)], 2), key: rig.key })
    ).toMatchObject({
      code: 'route_removed'
    })
  })

  it('refuses a record too large for one prompt once escaped', () => {
    rig = createInboxRig()
    // 40,000 code points that escape to six bytes each: valid at the schema, too big for a prompt.
    const result = rig.service.enqueue({
      request: request(rig, [slackRecord(1), slackRecord(2, { text: '\u0085'.repeat(40_000) })]),
      key: rig.key
    })
    expect(result).toMatchObject({ status: 'refused', code: 'invalid_request', index: 1 })
    expect(rig.service.listRoutes()[0]!.pending).toBe(0)
  })

  it('pushes back, retryably, once a route holds too much undelivered input', () => {
    rig = createInboxRig()
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
    const limits = EXTERNAL_INBOX_LIMITS as { maxPendingRecordsPerRoute: number }
    const saved = limits.maxPendingRecordsPerRoute
    limits.maxPendingRecordsPerRoute = 3
    onTestFinished(() => {
      limits.maxPendingRecordsPerRoute = saved
    })
    accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(1), slackRecord(2)]), key: rig.key })
    )
    const full = rig.service.enqueue({
      request: request(rig, [slackRecord(3), slackRecord(4)]),
      key: rig.key
    })
    expect(full).toMatchObject({ status: 'refused', code: 'backpressure', retryable: true })
    // Duplicates add nothing and still answer.
    expect(
      accepted(rig.service.enqueue({ request: request(rig, [slackRecord(1)]), key: rig.key }))
        .records[0]!.disposition
    ).toBe('duplicate')
    accepted(rig.service.enqueue({ request: request(rig, [slackRecord(3)]), key: rig.key }))
  })

  it('answers status by receipt and by the helper own external ids', async () => {
    rig = createInboxRig()
    const sent = accepted(
      rig.service.enqueue({ request: request(rig, [slackRecord(1), slackRecord(2)]), key: rig.key })
    )
    const byReceipt = await rig.service.status({ key: rig.key, receiptId: sent.receipt_id })
    expect(byReceipt?.records.map((entry) => [entry.seq, entry.state, entry.reason])).toEqual([
      [1, 'accepted_pending', 'window'],
      [2, 'accepted_pending', 'window']
    ])
    const byIds = await rig.service.status({
      key: rig.key,
      routeId: rig.routeId,
      externalIds: ['T1:A1:Ev2:maestro', 'never-sent']
    })
    expect(byIds?.records.map((entry) => entry.seq)).toEqual([2])
    expect(byIds?.unknown_external_ids).toEqual(['never-sent'])
    expect(await rig.service.status({ key: 'oxk_wrong', receiptId: sent.receipt_id })).toBeNull()
  })

  it('keeps every record under concurrent bursts from many callers, with unique ordered seqs', async () => {
    rig = createInboxRig()
    const bursts = Array.from({ length: 20 }, (_, caller) =>
      Promise.resolve().then(() =>
        rig.service.enqueue({
          request: request(
            rig,
            Array.from({ length: 10 }, (_, index) => slackRecord(caller * 10 + index + 1))
          ),
          key: rig.key
        })
      )
    )
    const results = (await Promise.all(bursts)).map(accepted)
    const seqs = results.flatMap((result) => result.records.map((entry) => entry.seq))
    expect(new Set(seqs).size).toBe(200)
    expect([...seqs].sort((a, b) => a - b)).toEqual(Array.from({ length: 200 }, (_, i) => i + 1))
    rig.reopen()
    expect(rig.service.listRoutes()[0]!.pending).toBe(200)
  })
})
