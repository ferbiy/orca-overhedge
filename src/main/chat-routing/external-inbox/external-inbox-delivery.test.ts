// Overhedge: external inbox delivery against a fake chat and a manual clock: the fixed window,
// idle and busy chats, holds, refusals, unknown outcomes, fences and rebinds. See OVERHEDGE.md,
// "External inbox".
import { afterEach, describe, expect, it } from 'vitest'
import { EXTERNAL_INBOX_LIMITS } from '../../../shared/chat-routing/external-inbox-contract'
import { refusalBackoffMs } from './external-inbox-delivery'
import {
  BINDING,
  createInboxRig,
  request,
  slackRecord,
  textsOf,
  type Rig
} from './external-inbox.test-fixture'

const WINDOW = EXTERNAL_INBOX_LIMITS.windowMs
let rig: Rig
afterEach(() => rig?.dispose())

function enqueue(...ns: number[]) {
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
  return result
}

async function states(receiptId: string): Promise<string[]> {
  const status = await rig.service.status({ key: rig.key, receiptId })
  return status!.records.map((entry) => `${entry.state}${entry.reason ? `:${entry.reason}` : ''}`)
}

describe('external inbox delivery', () => {
  it('waits out the fixed window, then hands an idle chat one batch with every record', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1, 2, 3).receipt_id
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(0)
    expect(await states(receipt)).toEqual(Array(3).fill('accepted_pending:window'))
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    expect(textsOf(rig.chat.admitted()[0]!)).toEqual(['message 1', 'message 2', 'message 3'])
    expect(rig.chat.sends[0]).toMatchObject({ sessionId: 'session-1', epoch: 'e1', fence: 7 })
    expect(await states(receipt)).toEqual(Array(3).fill('submitted'))
    rig.chat.turns.set('op-1', {
      status: 'timed_out',
      stage: 'turn_running',
      blockedOn: 'question'
    })
    expect(await states(receipt)).toEqual(Array(3).fill('turn_started:waiting_for_question'))
    rig.chat.finishAll()
    const done = await rig.service.status({ key: rig.key, receiptId: receipt })
    expect(done!.records[0]).toMatchObject({ state: 'turn_finished', turn_outcome: 'success' })
  })

  it('never extends the window: a steady stream still goes out every window', async () => {
    rig = createInboxRig()
    const firstArrival = new Map<number, number>()
    const sentAt: number[] = []
    for (let n = 1; n <= 40; n += 1) {
      enqueue(n)
      firstArrival.set(n, rig.clock.now())
      await rig.service.delivery.runOnce()
      while (sentAt.length < rig.chat.sends.length) {
        sentAt.push(rig.clock.now())
        rig.chat.finishAll()
      }
      rig.clock.advance(250)
    }
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    const batches = rig.chat.admitted().map(textsOf)
    expect(batches.flat()).toEqual(Array.from({ length: 40 }, (_, i) => `message ${i + 1}`))
    expect(batches.length).toBeGreaterThanOrEqual(4)
    // Each batch left no later than one window (plus one arrival step) after its first record.
    batches.slice(0, -1).forEach((texts, index) => {
      const first = Number(texts[0]!.split(' ')[1])
      expect(sentAt[index]! - firstArrival.get(first)!).toBeLessThanOrEqual(WINDOW + 250)
    })
  })

  it('waits for a busy chat, and keeps a held one held until a person lifts it', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.clock.advance(WINDOW)
    rig.chat.readiness_ = { kind: 'busy' }
    await rig.service.delivery.runOnce()
    expect(await states(receipt)).toEqual(['accepted_pending:chat_busy'])
    for (const reason of ['waiting_for_person', 'stopped_by_person', 'paused_after_failure']) {
      rig.chat.readiness_ = { kind: 'held', reason }
      rig.clock.advance(60_000)
      await rig.service.delivery.runOnce()
      expect(await states(receipt)).toEqual([`held:${reason}`])
    }
    expect(rig.chat.sends).toHaveLength(0)
    rig.chat.readiness_ = { kind: 'eligible' }
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
  })

  it('keeps the next batch back while the previous one is still queued in the chat', async () => {
    rig = createInboxRig()
    enqueue(1)
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    rig.chat.turns.set('op-1', { status: 'timed_out', stage: 'queued' })
    const second = enqueue(2).receipt_id
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    expect(await states(second)).toEqual(['accepted_pending:previous_batch_not_started'])
    rig.chat.turns.set('op-1', { status: 'timed_out', stage: 'turn_running' })
    await rig.service.delivery.runOnce()
    expect(rig.chat.admitted().map(textsOf)).toEqual([['message 1'], ['message 2']])
  })

  it('backs off after a refusal and retries under a new operation id', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'refuse'
    await rig.service.delivery.runOnce()
    expect(await states(receipt)).toEqual(['refused:send_blocked'])
    rig.chat.mode = 'admit'
    rig.clock.advance(refusalBackoffMs(1) - 1)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    rig.clock.advance(1)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends.map((send) => send.operationId)).toEqual(['op-1', 'op-2'])
    expect(rig.chat.admitted()).toHaveLength(1)
    expect(refusalBackoffMs(20)).toBe(5 * 60_000)
  })

  it('reconciles an unknown outcome with the ledger before any resend', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'unknown'
    await rig.service.delivery.runOnce()
    expect(await states(receipt)).toEqual(['outcome_unknown:agent_session_operation_unknown'])
    // Not in the ledger: the same operation id goes again (the chat would replay, never double).
    rig.chat.mode = 'admit'
    rig.clock.advance(5_000)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends.map((send) => send.operationId)).toEqual(['op-1', 'op-1'])
    expect(await states(receipt)).toEqual(['submitted'])
  })

  it('takes the ledger answer when the chat admitted but the reply was lost', async () => {
    rig = createInboxRig()
    enqueue(1)
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'admit_then_lose'
    await rig.service.delivery.runOnce()
    rig.clock.advance(5_000)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(1)
    expect(rig.chat.admitted()).toHaveLength(1)
  })

  it('never resends while the ledger cannot be read', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'unknown'
    await rig.service.delivery.runOnce()
    rig.chat.ledgerUnreadable = true
    rig.chat.mode = 'admit'
    for (let i = 0; i < 3; i += 1) {
      rig.clock.advance(5_000)
      await rig.service.delivery.runOnce()
    }
    expect(rig.chat.sends).toHaveLength(1)
    expect(await states(receipt)).toEqual(['outcome_unknown:admission_unreadable'])
  })

  it('fences on a cleared or deleted chat; a rebind with carry delivers to the new chat', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1, 2).receipt_id
    rig.clock.advance(WINDOW)
    rig.chat.binding_ = { kind: 'fenced', reason: 'chat_cleared_or_replaced' }
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(0)
    expect(await states(receipt)).toEqual(Array(2).fill('fenced:chat_cleared_or_replaced'))
    rig.chat.binding_ = { kind: 'ok', fence: 9, epoch: 'e7' }
    const { carried, route } = rig.service.rebindRoute({
      routeId: rig.routeId,
      binding: { ...BINDING, sessionId: 'session-2', epoch: 'e7' },
      carry: true
    })
    expect([carried, route.generation, route.state]).toEqual([2, 2, 'active'])
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends[0]).toMatchObject({ sessionId: 'session-2', epoch: 'e7', fence: 9 })
    expect(textsOf(rig.chat.admitted()[0]!)).toEqual(['message 1', 'message 2'])
  })

  it('a rebind without carry leaves older input fenced and sends none of it', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.service.rebindRoute({
      routeId: rig.routeId,
      binding: { ...BINDING, sessionId: 'session-2' },
      carry: false
    })
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(0)
    expect(await states(receipt)).toEqual(['fenced:route_rebound'])
  })

  it('a replaced context (same chat) sends the records again, once, without a new window', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.clock.advance(WINDOW)
    rig.chat.mode = 'epoch_moved'
    await rig.service.delivery.runOnce()
    rig.chat.binding_ = { kind: 'ok', fence: 7, epoch: 'e2' }
    rig.chat.mode = 'admit'
    await rig.service.delivery.runOnce()
    expect(await states(receipt)).toEqual(['accepted_pending:window'])
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends.map((send) => send.epoch)).toEqual(['e1', 'e2'])
    expect(rig.chat.admitted()).toHaveLength(1)
    expect(await states(receipt)).toEqual(['submitted'])
  })

  it('a removed route stops delivery and keeps every record', async () => {
    rig = createInboxRig()
    const receipt = enqueue(1).receipt_id
    rig.service.removeRoute(rig.routeId)
    rig.clock.advance(WINDOW)
    await rig.service.delivery.runOnce()
    expect(rig.chat.sends).toHaveLength(0)
    expect(await states(receipt)).toEqual(['fenced:route_removed'])
  })
})
