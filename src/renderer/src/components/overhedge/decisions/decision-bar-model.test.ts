import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { pendingDecisions, shortDecisionQuestion } from './decision-bar-model'

const DECISION = '> [!DECISION]\n> Drop the table?\n> - Drop now\n> - Keep'

function message(id: string, role: NativeChatMessage['role'], text = ''): NativeChatMessage {
  const item: NativeChatMessage = {
    id,
    role,
    blocks: text ? [{ type: 'text', text }] : [],
    timestamp: null,
    source: 'transcript'
  }
  return item
}

const words = (item: NativeChatMessage): string =>
  item.blocks.map((block) => ('text' in block ? String(block.text) : '')).join('')

describe('pendingDecisions', () => {
  it("lists the latest assistant message's decisions", () => {
    const pending = pendingDecisions(
      [message('u1', 'user', 'go'), message('a1', 'assistant', `Done.\n\n${DECISION}`)],
      false,
      words
    )
    expect(pending?.messageId).toBe('a1')
    expect(pending?.decisions.map((decision) => decision.question)).toEqual(['Drop the table?'])
  })

  it('hides once the person sent a message after it', () => {
    expect(
      pendingDecisions(
        [message('a1', 'assistant', DECISION), message('u2', 'user', '1. Drop now')],
        false,
        words
      )
    ).toBeNull()
  })

  it('hides while the agent is working on a turn', () => {
    expect(pendingDecisions([message('a1', 'assistant', DECISION)], true, words)).toBeNull()
  })

  it('looks past tool rows, reasoning and assistant rows without words', () => {
    const pending = pendingDecisions(
      [
        message('a1', 'assistant', DECISION),
        message('t1', 'tool'),
        message('r1', 'reasoning', 'thinking'),
        message('a2', 'assistant')
      ],
      false,
      words
    )
    expect(pending?.messageId).toBe('a1')
  })

  it('hides when the latest assistant words have no decision, even if an earlier one had', () => {
    expect(
      pendingDecisions(
        [message('a1', 'assistant', DECISION), message('a2', 'assistant', 'All done.')],
        false,
        words
      )
    ).toBeNull()
  })

  it("reads a message's words as its row draws them by default", () => {
    expect(pendingDecisions([message('a1', 'assistant', DECISION)], false)?.decisions).toHaveLength(
      1
    )
  })

  it('is empty for an empty chat', () => {
    expect(pendingDecisions([], false, words)).toBeNull()
  })
})

describe('shortDecisionQuestion', () => {
  it('cuts a long question with an ellipsis', () => {
    expect(shortDecisionQuestion('a'.repeat(10), 6)).toBe('aaaaa…')
    expect(shortDecisionQuestion('short', 6)).toBe('short')
  })
})
