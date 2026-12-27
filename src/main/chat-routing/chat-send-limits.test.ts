import { describe, expect, it } from 'vitest'
import {
  CHAT_SEND_MAX_HOPS,
  CHAT_SEND_WINDOWS,
  ChatSendLimits,
  checkChatSendHops,
  formatChatSendAudit,
  formatRetryWait
} from './chat-send-limits'

function limits(start = 1_000_000) {
  let now = start
  const store = new ChatSendLimits(undefined, () => now)
  return {
    store,
    advance: (ms: number) => {
      now += ms
    }
  }
}

describe('ChatSendLimits', () => {
  it('allows 10 messages per 10 minutes to one recipient, then refuses with the wait', () => {
    const { store, advance } = limits()
    for (let index = 0; index < 10; index += 1) {
      expect(store.take('a', 'maestro@local', 'maestro')).toEqual({ ok: true })
      advance(1_000)
    }
    const refused = store.check('a', 'maestro@local', 'maestro')
    expect(refused).toMatchObject({ ok: false, code: 'rate_limited' })
    // The first send (10 s ago) frees a slot 10 minutes after it went.
    expect(refused.ok ? 0 : refused.retryInMs).toBe(10 * 60_000 - 10_000)
    expect(refused.ok ? '' : refused.message).toBe(
      'Too many messages to maestro; try again in 10 min. Nothing was sent.'
    )
    advance(10 * 60_000)
    expect(store.check('a', 'maestro@local', 'maestro')).toEqual({ ok: true })
  })

  it('keeps senders and recipients apart', () => {
    const { store } = limits()
    for (let index = 0; index < 10; index += 1) {
      store.record('a', 'x@local')
    }
    expect(store.check('a', 'x@local').ok).toBe(false)
    expect(store.check('b', 'x@local').ok).toBe(true)
    expect(store.check('a', 'y@local').ok).toBe(true)
    // Case and padding never make a second key.
    expect(store.check(' A ', 'X@LOCAL').ok).toBe(false)
  })

  it('uses the spec windows: 10 per 10 min and 60 per hour', () => {
    expect(CHAT_SEND_WINDOWS).toEqual([
      { limit: 10, windowMs: 10 * 60_000 },
      { limit: 60, windowMs: 60 * 60_000 }
    ])
  })

  it('applies the longer window even when the shorter one has room', () => {
    let now = 0
    const store = new ChatSendLimits(
      [
        { limit: 2, windowMs: 10 },
        { limit: 3, windowMs: 100 }
      ],
      () => now
    )
    for (const at of [0, 20, 40]) {
      now = at
      expect(store.take('a', 'b').ok).toBe(true)
    }
    now = 60
    const refused = store.check('a', 'b')
    // The short window is empty; the long one holds 3 until the first send ages out at 100.
    expect(refused).toMatchObject({ ok: false, code: 'rate_limited', retryInMs: 40 })
    now = 100
    expect(store.check('a', 'b').ok).toBe(true)
  })

  it('check never counts; record counts', () => {
    const { store } = limits()
    for (let index = 0; index < 20; index += 1) {
      store.check('a', 'b')
    }
    expect(store.check('a', 'b').ok).toBe(true)
  })
})

describe('checkChatSendHops', () => {
  it('lets a direct send and one relay through, never a relayed item again', () => {
    expect(CHAT_SEND_MAX_HOPS).toBe(2)
    expect(checkChatSendHops(undefined)).toEqual({ ok: true })
    expect(checkChatSendHops(1)).toEqual({ ok: true })
    expect(checkChatSendHops(2)).toMatchObject({ ok: false, code: 'too_many_hops' })
    expect(checkChatSendHops(-1)).toMatchObject({ ok: false, code: 'too_many_hops' })
  })
})

describe('formatRetryWait', () => {
  it('reads as minutes or hours, never zero', () => {
    expect(formatRetryWait(1)).toBe('1 min')
    expect(formatRetryWait(9.5 * 60_000)).toBe('10 min')
    expect(formatRetryWait(60 * 60_000)).toBe('1 h')
    expect(formatRetryWait(65 * 60_000)).toBe('1 h 5 min')
  })
})

describe('formatChatSendAudit', () => {
  it('names host, target, length and route, and has no field for the message', () => {
    const line = formatChatSendAudit({
      role: 'hub',
      path: 'hub-relay',
      host: 'orca-ide',
      target: 'orca_session_id:abc',
      route: 'hub',
      length: 42,
      outcome: 'delivered'
    })
    expect(line).toBe(
      '[overhedge:chat-send] role=hub path=hub-relay host="orca-ide" target="orca_session_id:abc" route=hub length=42 outcome=delivered'
    )
  })
})
