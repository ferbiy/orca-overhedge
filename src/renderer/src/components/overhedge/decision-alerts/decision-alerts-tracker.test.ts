import { describe, expect, it, vi } from 'vitest'
import type { OverhedgeOpenDecision } from '../../../../../shared/rpc-contract/overhedge-open-decisions-params'
import {
  createDecisionAlertsTracker,
  type DecisionRead,
  type TrackedChat
} from './decision-alerts-tracker'
import { createDecisionSeenSet, type SeenStorage } from './decision-alerts-seen'

function memoryStorage(): SeenStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    }
  }
}

const d = (id: string, question = `Q ${id}?`): OverhedgeOpenDecision => ({
  id,
  messageId: id.split('#')[0] ?? id,
  question
})

type Ctx = { target: { kind: 'local' } | { kind: 'environment'; environmentId: string } }

function setup(storage = memoryStorage(), reads: DecisionRead[] = []) {
  const queue = [...reads]
  const read = vi.fn(
    async (_chat: TrackedChat<Ctx>): Promise<DecisionRead> =>
      queue.shift() ?? { kind: 'unreachable', error: 'none' }
  )
  const publish = vi.fn()
  const announce = vi.fn()
  let supported = true
  const tracker = createDecisionAlertsTracker<Ctx>({
    read,
    supported: () => supported,
    seen: createDecisionSeenSet(storage),
    publish,
    announce
  })
  const answer = (open: OverhedgeOpenDecision[]): void => {
    queue.push({ kind: 'answer', value: { sessionId: 's1', open } })
  }
  return {
    tracker,
    read,
    publish,
    announce,
    answer,
    storage,
    unsupport: () => {
      supported = false
    }
  }
}

const local: Ctx = { target: { kind: 'local' } }
const chat = { sessionId: 's1', context: local }

describe('decision alerts tracker', () => {
  it('only records what is open at the first read, then announces each new decision once', async () => {
    const t = setup()
    t.answer([d('a#0')])
    await t.tracker.refresh(chat)
    expect(t.publish).toHaveBeenLastCalledWith('s1', [d('a#0')])
    expect(t.announce).not.toHaveBeenCalled()

    t.answer([d('a#0'), d('b#0'), d('b#1')])
    await t.tracker.refresh(chat)
    expect(t.announce).toHaveBeenCalledTimes(1)
    expect(t.announce.mock.calls[0]?.[1]).toEqual([d('b#0'), d('b#1')])

    // The same decisions again (another edge, a status change): nothing new.
    t.answer([d('a#0'), d('b#0'), d('b#1')])
    await t.tracker.refresh(chat)
    expect(t.announce).toHaveBeenCalledTimes(1)
  })

  it('never announces again after a restart, but does announce what is new after it', async () => {
    const storage = memoryStorage()
    const first = setup(storage)
    first.answer([])
    await first.tracker.refresh(chat)
    first.answer([d('a#0')])
    await first.tracker.refresh(chat)
    expect(first.announce).toHaveBeenCalledTimes(1)

    // A new window over the same storage: its first read seeds, the old decision stays quiet.
    const second = setup(storage)
    second.answer([d('a#0')])
    await second.tracker.refresh(chat)
    second.answer([d('a#0')])
    await second.tracker.refresh(chat)
    expect(second.announce).not.toHaveBeenCalled()
    second.answer([d('a#0'), d('c#0')])
    await second.tracker.refresh(chat)
    expect(second.announce.mock.calls[0]?.[1]).toEqual([d('c#0')])
  })

  it('clears the count once the decisions are answered', async () => {
    const t = setup()
    t.answer([d('a#0'), d('a#1')])
    await t.tracker.refresh(chat)
    t.answer([])
    await t.tracker.refresh(chat)
    expect(t.publish).toHaveBeenLastCalledWith('s1', [])
    expect(t.announce).not.toHaveBeenCalled()
  })

  it('reads a remote server chat through its own target and keeps the last count when unreachable', async () => {
    const t = setup()
    const remote = {
      sessionId: 's1',
      context: { target: { kind: 'environment' as const, environmentId: 'env-1' } }
    }
    t.answer([d('a#0')])
    await t.tracker.refresh(remote)
    expect(t.read.mock.calls[0]?.[0]).toBe(remote)
    t.publish.mockClear()
    await t.tracker.refresh(remote)
    expect(t.publish).not.toHaveBeenCalled()
  })

  it('hides the count for a server that predates the read', async () => {
    const t = setup(memoryStorage(), [{ kind: 'unsupported' }])
    await t.tracker.refresh(chat)
    expect(t.publish).toHaveBeenLastCalledWith('s1', null)
    t.unsupport()
    await t.tracker.refresh(chat)
    expect(t.read).toHaveBeenCalledTimes(1)
  })

  it('never overlaps reads of one chat; a request during a read runs once after it', async () => {
    const t = setup()
    t.answer([])
    t.answer([d('a#0')])
    t.answer([d('a#0')])
    const one = t.tracker.refresh(chat)
    void t.tracker.refresh(chat)
    void t.tracker.refresh(chat)
    await one
    expect(t.read).toHaveBeenCalledTimes(2)
    expect(t.announce).toHaveBeenCalledTimes(1)
  })

  it('forgets a chat whose tab closed and seeds it again when it comes back', async () => {
    const t = setup()
    t.answer([d('a#0')])
    await t.tracker.refresh(chat)
    t.tracker.forget('s1')
    expect(t.publish).toHaveBeenLastCalledWith('s1', null)
    t.answer([d('a#0'), d('b#0')])
    await t.tracker.refresh(chat)
    expect(t.announce).not.toHaveBeenCalled()
  })
})

describe('decision seen-set', () => {
  it('survives a bad storage and keeps a bounded list per chat', () => {
    const storage = memoryStorage()
    storage.setItem('overhedge.decisionAlerts.seen.v1', '{not json')
    const seen = createDecisionSeenSet(storage)
    seen.add(
      's',
      Array.from({ length: 80 }, (_, index) => `m#${index}`)
    )
    expect(seen.has('s', 'm#79')).toBe(true)
    expect(seen.has('s', 'm#0')).toBe(false)
    expect(createDecisionSeenSet(storage).has('s', 'm#79')).toBe(true)
  })
})
