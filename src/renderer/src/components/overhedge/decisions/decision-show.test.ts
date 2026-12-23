// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { useBotLinkItemTarget } from '@/lib/agent-session/open/bot-link-item-target'
import { showDecisionInChat, type ShowDecisionDeps } from './decision-show'

let pane: HTMLElement
let panel: HTMLElement
let transcript: HTMLElement
let clock = 0

function deps(): ShowDecisionDeps & { notFound: Mock<() => void> } {
  return {
    now: () => clock,
    // Each frame advances 100 ms.
    nextFrame: (callback) => {
      setTimeout(() => {
        clock += 100
        callback()
      }, 0)
    },
    notFound: vi.fn<() => void>()
  }
}

function card(id: string): HTMLElement {
  const element = document.createElement('div')
  element.setAttribute('data-overhedge-decision', id)
  element.scrollIntoView = vi.fn()
  return element
}

/** A stand-in for the transcript's virtualized jump: on a link target it consumes it and, a
 *  frame later, mounts the message row and its card, as the real window does after scrolling. */
function mockVirtualizer(rows: Record<string, string[]>, delayMs = 0): () => void {
  return useBotLinkItemTarget.subscribe((state) => {
    const target = state.target
    if (!target?.itemId) {
      return
    }
    const cards = rows[target.itemId]
    target.settled?.(cards ? 'landed' : 'missing')
    useBotLinkItemTarget.setState({ target: null })
    if (!cards) {
      return
    }
    setTimeout(() => {
      const row = document.createElement('div')
      row.setAttribute('data-native-chat-row-key', target.itemId ?? '')
      for (const id of cards) {
        row.append(card(id))
      }
      transcript.append(row)
    }, delayMs)
  })
}

beforeEach(() => {
  clock = 0
  useBotLinkItemTarget.setState({ target: null, prompt: null })
  pane = document.createElement('div')
  transcript = document.createElement('div')
  panel = document.createElement('section')
  pane.append(transcript, panel)
  document.body.append(pane)
})
afterEach(() => {
  pane.remove()
  vi.useRealTimers()
})

describe('showDecisionInChat', () => {
  it('scrolls to a mounted card at once and pulses it', async () => {
    const mounted = card('a#0')
    transcript.append(mounted)
    const result = await showDecisionInChat(
      { from: panel, decisionId: 'a#0', messageId: 'a', sessionId: 's1' },
      deps()
    )
    expect(result).toBe('shown')
    expect(mounted.scrollIntoView).toHaveBeenCalled()
    expect(mounted.hasAttribute('data-flash')).toBe(true)
    expect(useBotLinkItemTarget.getState().target).toBeNull()
  })

  it('jumps the virtualized transcript to an unmounted message, then shows its card', async () => {
    const seen: unknown[] = []
    const unsubscribeSeen = useBotLinkItemTarget.subscribe((state) => seen.push(state.target))
    const unsubscribe = mockVirtualizer({ old: ['old#0', 'old#1'] })
    const result = await showDecisionInChat(
      { from: panel, decisionId: 'old#1', messageId: 'old', sessionId: 's1' },
      deps()
    )
    unsubscribe()
    unsubscribeSeen()
    expect(seen[0]).toMatchObject({ sessionId: 's1', itemId: 'old' })
    expect(result).toBe('shown')
    const shown = transcript.querySelector<HTMLElement>('[data-overhedge-decision="old#1"]')
    expect(shown?.scrollIntoView).toHaveBeenCalled()
    expect(shown?.hasAttribute('data-flash')).toBe(true)
  })

  it('waits out slow history, and a second press joins the jump instead of restarting it', async () => {
    const used = deps()
    const press = () =>
      showDecisionInChat(
        { from: panel, decisionId: 'old#0', messageId: 'old', sessionId: 's1' },
        used
      )
    const first = press()
    const target = useBotLinkItemTarget.getState().target
    await vi.waitFor(() => expect(clock).toBeGreaterThan(10_000))
    const second = press()
    expect(useBotLinkItemTarget.getState().target).toBe(target)
    const old = card('old#0')
    transcript.append(old)
    target?.settled?.('landed')
    useBotLinkItemTarget.setState({ target: null })
    expect(await Promise.all([first, second])).toEqual(['shown', 'shown'])
    expect(old.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(used.notFound).not.toHaveBeenCalled()
  })

  it('toasts when the chat has no session to jump in', async () => {
    const used = deps()
    expect(
      await showDecisionInChat(
        { from: panel, decisionId: 'a#0', messageId: 'a', sessionId: null },
        used
      )
    ).toBe('missing')
    expect(used.notFound).toHaveBeenCalledTimes(1)
  })

  it('toasts and withdraws the jump when the transcript never takes it', async () => {
    const used = deps()
    const result = await showDecisionInChat(
      { from: panel, decisionId: 'a#0', messageId: 'a', sessionId: 's1' },
      used
    )
    expect(result).toBe('missing')
    expect(used.notFound).toHaveBeenCalledTimes(1)
    expect(useBotLinkItemTarget.getState().target).toBeNull()
  })

  it('leaves the toast to the transcript when it reports the message missing', async () => {
    const used = deps()
    // Consumes the target without drawing anything, as the navigation does for a missing message
    // (it shows its own "Couldn't find that message." toast).
    const unsubscribe = mockVirtualizer({})
    const result = await showDecisionInChat(
      { from: panel, decisionId: 'gone#0', messageId: 'gone', sessionId: 's1' },
      used
    )
    unsubscribe()
    expect(result).toBe('missing')
    expect(used.notFound).not.toHaveBeenCalled()
  })

  it('toasts when the message lands but its card never draws', async () => {
    const used = deps()
    const unsubscribe = mockVirtualizer({ plain: [] })
    const result = await showDecisionInChat(
      { from: panel, decisionId: 'plain#0', messageId: 'plain', sessionId: 's1' },
      used
    )
    unsubscribe()
    expect(result).toBe('missing')
    expect(used.notFound).toHaveBeenCalledTimes(1)
  })
})
