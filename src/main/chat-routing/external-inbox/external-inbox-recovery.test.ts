// Overhedge: external inbox crash recovery. Each test stops the inbox at one point, reopens the
// same file in a new service and checks nothing is lost and nothing reaches the chat twice. See
// OVERHEDGE.md, "External inbox".
import { afterEach, describe, expect, it } from 'vitest'
import { EXTERNAL_INBOX_LIMITS } from '../../../shared/chat-routing/external-inbox-contract'
import { openBatch, sealBatch } from './external-inbox-batches'
import {
  createInboxRig,
  flush,
  request,
  slackRecord,
  textsOf,
  type Rig
} from './external-inbox.test-fixture'

const WINDOW = EXTERNAL_INBOX_LIMITS.windowMs
let rig: Rig
afterEach(() => rig?.dispose())

function enqueue(...ns: number[]): string {
  const result = rig.service.enqueue({
    request: request(
      rig,
      ns.map((n) => slackRecord(n))
    ),
    key: rig.key
  })
  if (result.status !== 'accepted') {
    throw new Error(result.code)
  }
  return result.receipt_id
}

async function stateOf(receiptId: string): Promise<string[]> {
  const status = await rig.service.status({ key: rig.key, receiptId })
  return status!.records.map((entry) => entry.state)
}

describe('external inbox crash recovery', () => {
  it('after intake, before any delivery: the reopened inbox delivers', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1, 2)
    rig.reopen()
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    expect(rig.chat.admitted().map(textsOf)).toEqual([['message 1', 'message 2']])
    expect(await stateOf(receipt)).toEqual(['submitted', 'submitted'])
  })

  it('after sealing, before the first attempt: the sealed batch goes out as sealed', async () => {
    rig = createInboxRig()
    enqueue(1)
    rig.clock.advance(WINDOW)
    const sealed = sealBatch(rig.service.db, {
      routeId: rig.routeId,
      now: rig.clock.now(),
      epoch: 'e1'
    })!
    rig.reopen()
    enqueue(2)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    expect(rig.chat.sends[0]!.batchId).toBe(sealed.batch_id)
    expect(rig.chat.sends[0]!.prompt).toBe(sealed.prompt)
  })

  it('after the operation id was saved, before the chat saw it: resent under that same id', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1)
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'hang'
    void rig.service.delivery.runOnce()
    await flush()
    expect(rig.chat.sends).toHaveLength(1)
    expect(rig.chat.admitted()).toHaveLength(0)
    rig.reopen()
    rig.chat.mode = 'admit'
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends.map((send) => send.operationId)).toEqual(['op-1', 'op-1'])
    expect(rig.chat.sends[1]!.prompt).toBe(rig.chat.sends[0]!.prompt)
    expect(rig.chat.admitted()).toHaveLength(1)
    expect(await stateOf(receipt)).toEqual(['submitted'])
  })

  it('after the chat admitted, before the inbox recorded it: never sent again', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1)
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'admit_then_hang'
    void rig.service.delivery.runOnce()
    await flush()
    rig.reopen()
    rig.chat.mode = 'admit'
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    expect(openBatch(rig.service.db, rig.routeId)).toBeNull()
    expect(await stateOf(receipt)).toEqual(['submitted'])
    rig.chat.finishAll()
    expect(await stateOf(receipt)).toEqual(['turn_finished'])
  })

  it('after an unknown outcome: a reopened inbox reconciles before it resends', async () => {
    rig = createInboxRig()
    enqueue(1)
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'admit_then_lose'
    await rig.service.delivery.runOnce()
    rig.reopen()
    rig.clock.advance(5_000)
    rig.chat.mode = 'admit'
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    expect(rig.chat.admitted()).toHaveLength(1)
  })

  it('keeps receipts, dedup keys and order across reopen, and prunes only finished bodies', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1, 2)
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    rig.chat.finishAll()
    await rig.service.status({ key: rig.key, receiptId: receipt })
    const waiting = enqueue(3)
    rig.clock.advance(EXTERNAL_INBOX_LIMITS.finishedBodyRetentionMs + 1)
    rig.reopen()
    rig.service.start()
    rig.service.delivery.stop()
    const status = await rig.service.status({ key: rig.key, receiptId: receipt })
    expect(status!.records.map((entry) => [entry.state, entry.body_pruned])).toEqual([
      ['turn_finished', true],
      ['turn_finished', true]
    ])
    const pending = await rig.service.status({ key: rig.key, receiptId: waiting })
    expect(pending!.records[0]!.body_pruned).toBeUndefined()
    const again = rig.service.enqueue({ request: request(rig, [slackRecord(1)]), key: rig.key })
    expect(again).toMatchObject({
      status: 'accepted',
      records: [{ disposition: 'duplicate', seq: 1 }]
    })
  })
})
