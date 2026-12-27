// Overhedge: the external inbox against a real native chat host (both adapters): an idle chat
// takes the batch as a handed-over submission, a busy one only after its turn, a restart is
// reconciled from the chat's own ledger. See OVERHEDGE.md, "External inbox".
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EXTERNAL_INBOX_LIMITS } from '../../../shared/chat-routing/external-inbox-contract'
import { newPrincipalKey, principalKeyHash } from '../../../shared/chat-routing/external-inbox-key'
import { testOrcaSessionId } from '../../../shared/agent-session/identity/orca-session-address-test-fixture'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import {
  HOST_TEST_NOW,
  HOST_TEST_THREAD
} from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { createExternalInboxHostPort } from './external-inbox-host-port'
import { ExternalInboxService } from './external-inbox-service'
import { ManualClock, request, slackRecord } from './external-inbox.test-fixture'

const CHAT = testOrcaSessionId('7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d')
const ROUTE = 'maestro-slack'
let rig: QueuedMessageTestRig | undefined
let service: ExternalInboxService | undefined
let dir: string | undefined

afterEach(async () => {
  service?.close()
  service = undefined
  setStructuredAgentSessionHost(null)
  await rig?.dispose()
  rig = undefined
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

async function start(agent: 'codex' | 'claude') {
  const current = await createQueuedMessageTestRig({
    sessionId: CHAT,
    ...(agent === 'claude' ? { agent: 'claude' as const } : {})
  })
  rig = current
  setStructuredAgentSessionHost(current.host)
  dir = mkdtempSync(join(tmpdir(), 'oh-external-inbox-host-'))
  const clock = new ManualClock(HOST_TEST_NOW)
  const port = createExternalInboxHostPort({ host: () => current.host })
  const key = newPrincipalKey()
  const open = () => new ExternalInboxService(join(dir!, 'inbox.sqlite'), port, { clock })
  service = open()
  const binding = await port.binding({ orcaSessionId: CHAT, sessionId: CHAT })
  if (binding.kind !== 'ok') {
    throw new Error(`binding ${binding.kind}: ${binding.reason}`)
  }
  service.addPrincipal({ principal: 'kit', source: 'slack', keyHash: principalKeyHash(key) })
  service.addRoute({
    routeId: ROUTE,
    principal: 'kit',
    binding: {
      chatLabel: 'maestro',
      orcaSessionId: CHAT,
      sessionId: CHAT,
      epoch: binding.epoch,
      agent,
      workspace: null,
      hostLabel: 'local'
    }
  })
  const enqueue = (...ns: number[]) => {
    const result = service!.enqueue({
      request: request(
        { routeId: ROUTE },
        ns.map((n) => slackRecord(n))
      ),
      key
    })
    if (result.status !== 'accepted') {
      throw new Error(result.code)
    }
    return result.receipt_id
  }
  const states = async (receiptId: string) =>
    (await service!.status({ key, receiptId }))!.records.map((entry) =>
      entry.state === 'outcome_unknown' ? `${entry.state}:${entry.reason}` : entry.state
    )
  const operationIds = () => {
    const query = service!.db.prepare('SELECT operation_id FROM batches ORDER BY batch_seq')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a row of the inbox schema.
    const rows = query.all() as { operation_id: string | null }[]
    return rows.map((row) => row.operation_id)
  }
  const deliver = async () => {
    clock.advance(EXTERNAL_INBOX_LIMITS.windowMs)
    await service!.delivery.runOnce()
  }
  const reopen = () => {
    service!.close()
    service = open()
  }
  return { current, port, clock, enqueue, states, operationIds, deliver, reopen }
}

/** The provider's record of one turn for a submission, as its lifecycle stream writes it. */
async function writeTurn(
  current: QueuedMessageTestRig,
  clientMessageId: string,
  turnId: string,
  state: 'running' | 'completed'
): Promise<void> {
  current.providerEvents().appendLifecycleBatch!(
    `${turnId}:${state}`,
    [
      {
        kind: 'item',
        identity: { provider: 'codex', threadId: HOST_TEST_THREAD, turnId, ordinal: 0 },
        body: {
          kind: 'turn',
          turnId,
          userItemId: agentJournalSubmissionKey(clientMessageId),
          state,
          startedAt: HOST_TEST_NOW,
          ...(state === 'running' ? {} : { completedAt: HOST_TEST_NOW + 1, outcome: 'success' })
        },
        turnScope: AGENT_JOURNAL_THREAD_SCOPE
      }
    ],
    { lifecycle: true }
  )
  await current.host.flushStreamedEvents(CHAT)
}

/** Lets the chat's child start, so a send is handed over. */
async function handedOver(current: QueuedMessageTestRig, id: string): Promise<void> {
  await eventually(async () => {
    if (current.host.collaboratorsForTests().sessions.get(CHAT)?.child?.phase === 'starting') {
      await current.proveStart()
    }
    expect((await current.submission(id))?.handedOverAt).toBeDefined()
  })
}

describe.each(['codex', 'claude'] as const)('external inbox on a real %s chat', (agent) => {
  it('an idle chat takes one batch as a handed-over submission from the inbox, not the person', async () => {
    const t = await start(agent)
    expect(await t.port.readiness(CHAT)).toEqual({ kind: 'eligible' })
    const receipt = t.enqueue(1, 2)
    await t.deliver()
    const [operationId] = t.operationIds()
    expect(operationId).toMatch(/^\d{13}-[0-9a-f]{32}$/)
    await handedOver(t.current, operationId!)
    expect(await t.states(receipt)).toEqual(['submitted', 'submitted'])
    const history = JSON.stringify(
      await t.current.host.history({ sessionId: CHAT, direction: 'tail' })
    )
    expect(history).toContain(`external-inbox:${ROUTE}`)
    expect(history).toContain('message 2')
    // A second pass never sends it again.
    await t.deliver()
    expect(t.operationIds()).toEqual([operationId])
  })
})

describe('external inbox on a real chat: busy, finished turns and restarts', () => {
  it('queues behind a running turn, never into it, then reports the turn it took', async () => {
    const t = await start('codex')
    const person = await t.current.workingSend()
    await t.current.settleAccepted(person, 'person-turn')
    await writeTurn(t.current, person, 'person-turn', 'running')
    expect(await t.port.readiness(CHAT)).toEqual({ kind: 'busy' })
    const receipt = t.enqueue(1)
    await t.deliver()
    expect(t.operationIds()).toEqual([])
    expect(await t.states(receipt)).toEqual(['accepted_pending'])
    await writeTurn(t.current, person, 'person-turn', 'completed')
    await eventually(async () => expect(await t.port.readiness(CHAT)).toEqual({ kind: 'eligible' }))
    await t.deliver()
    const [operationId] = t.operationIds()
    await handedOver(t.current, operationId!)
    await t.current.settleAccepted(operationId!, 'inbox-turn')
    await writeTurn(t.current, operationId!, 'inbox-turn', 'completed')
    await eventually(async () => expect(await t.states(receipt)).toEqual(['turn_finished']))
  })

  it('after a restart, reconciles the saved operation with the chat ledger and sends nothing twice', async () => {
    const t = await start('codex')
    const receipt = t.enqueue(1)
    await t.deliver()
    const [operationId] = t.operationIds()
    // Make the inbox forget it heard back: the batch is as it was before the answer.
    t.reopen()
    service!.db
      .prepare("UPDATE batches SET state = 'unknown', reason = 'restart', next_attempt_at = 0")
      .run()
    await t.current.quitRestartHostProcess()
    setStructuredAgentSessionHost(t.current.host)
    expect(await t.port.admission(CHAT, operationId!)).toBe('accepted')
    await t.deliver()
    expect(t.operationIds()).toEqual([operationId])
    expect(service!.db.prepare('SELECT state, attempt FROM batches').get()).toEqual({
      state: 'admitted',
      attempt: 1
    })
    // What the record shows now is the chat's own verdict after its restart, as `orca agent wait`
    // reads it (since 1.4.316 a send the restart cut reads as unsent: `removed`); whatever it is,
    // the batch is never sent again.
    expect(['submitted', 'outcome_unknown:unattributed', 'outcome_unknown:removed']).toContain(
      (await t.states(receipt))[0]
    )
    await t.deliver()
    expect(t.operationIds()).toEqual([operationId])
  })

  it('fences the route when the chat it names is gone', async () => {
    const t = await start('codex')
    expect(await t.port.binding({ orcaSessionId: 'orca-missing', sessionId: 'missing' })).toEqual({
      kind: 'fenced',
      reason: 'chat_deleted'
    })
  })
})
