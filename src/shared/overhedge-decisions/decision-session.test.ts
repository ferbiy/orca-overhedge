import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../native-chat/native-chat-types'
import {
  answeredCount,
  chatDecisionIds,
  decisionAnswersBlock,
  openSessionDecisionState,
  openSessionDecisions,
  sameDecisionQuestion,
  withDecisionAnswers
} from './decision-session'

const A = [
  '> [!DECISION]',
  '> Drop the old table now?',
  '> - Drop now',
  '> - Keep 30 days',
  '',
  '> [!DECISION]',
  '> Switch tonight or Monday?',
  '> - Tonight',
  '> - Monday'
].join('\n')
const B = '> [!DECISION]\n> Publish the report now?\n> - Publish now\n> - Wait'

function agent(id: string, text: string): NativeChatMessage {
  return {
    id,
    role: 'assistant',
    blocks: [{ type: 'text', text }],
    timestamp: null,
    source: 'transcript'
  }
}
function person(
  id: string,
  text: string,
  extra: Partial<NativeChatMessage> = {}
): NativeChatMessage {
  return {
    id,
    role: 'user',
    blocks: [{ type: 'text', text }],
    timestamp: null,
    source: 'transcript',
    ...extra
  }
}
const words = (message: NativeChatMessage): string =>
  message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('\n')

describe('openSessionDecisions', () => {
  it('numbers decisions across messages with stable ids (the founder case: A asks 1 and 2, B asks 1)', () => {
    const open = openSessionDecisions([agent('a', A), agent('b', B)], words)
    expect(open.map((decision) => [decision.id, decision.number, decision.question])).toEqual([
      ['a#0', 1, 'Drop the old table now?'],
      ['a#1', 2, 'Switch tonight or Monday?'],
      ['b#0', 3, 'Publish the report now?']
    ])
  })

  it('keeps three distinct answers for the three decisions, in order, in the sent block', () => {
    const open = openSessionDecisions([agent('a', A), agent('b', B)], words)
    const answers = new Map([
      ['a#0', 'Keep 30 days'],
      ['a#1', 'Monday'],
      ['b#0', 'Publish now']
    ])
    expect(answeredCount(open, answers)).toBe(3)
    expect(decisionAnswersBlock(open, answers)).toBe(
      [
        '> Drop the old table now?\n\nKeep 30 days',
        '> Switch tonight or Monday?\n\nMonday',
        '> Publish the report now?\n\nPublish now'
      ].join('\n\n')
    )
  })

  it("resets on the person's delivered message", () => {
    const open = openSessionDecisions([agent('a', A), person('u', 'ok'), agent('b', B)], words)
    expect(open.map((decision) => [decision.id, decision.number])).toEqual([['b#0', 1]])
  })

  it('is not reset by agent mail arriving as a user row', () => {
    const mail = person('m', 'from a worker', {
      from: { kind: 'agent', senders: [], orchestration: null }
    })
    expect(openSessionDecisions([agent('a', A), mail, agent('b', B)], words)).toHaveLength(3)
  })

  it('hides what a message still on its way already quotes, and renumbers the rest', () => {
    const queued = person('q', '> Drop the old table now?\n\nKeep 30 days', { queued: true })
    const open = openSessionDecisions([agent('a', A), agent('b', B), queued], words)
    expect(open.map((decision) => [decision.id, decision.number])).toEqual([
      ['a#1', 1],
      ['b#0', 2]
    ])
  })

  it('leaves out decisions whose answers already left in a queued card', () => {
    const open = openSessionDecisions([agent('a', A), agent('b', B)], words, new Set(['a#0']))
    expect(open.map((decision) => decision.id)).toEqual(['a#1', 'b#0'])
  })

  it('lists every decision id since the last delivered message', () => {
    expect([...chatDecisionIds([agent('a', A), person('u', 'ok'), agent('b', B)], words)]).toEqual([
      'b#0'
    ])
  })
})

describe('a question asked again', () => {
  const again = '> [!DECISION]\n>   drop the OLD table now?  \n> - Drop now'
  const similar = '> [!DECISION]\n> Drop the old table right now?\n> - Drop now'

  it('keeps only the newest ask in the open list, numbered once, and names the older one', () => {
    const state = openSessionDecisionState([agent('a', A), agent('b', B), agent('c', again)], words)
    expect(state.open.map((decision) => [decision.id, decision.number])).toEqual([
      ['a#1', 1],
      ['b#0', 2],
      ['c#0', 3]
    ])
    expect([...state.superseded]).toEqual([['a#0', 'c#0']])
  })

  it('keeps both when the wording differs at all', () => {
    const state = openSessionDecisionState([agent('a', A), agent('c', similar)], words)
    expect(state.open.map((decision) => decision.id)).toEqual(['a#0', 'a#1', 'c#0'])
    expect(state.superseded.size).toBe(0)
  })

  it('does not count a question already answered and sent', () => {
    const state = openSessionDecisionState(
      [agent('a', A), agent('c', again)],
      words,
      new Set(['a#0'])
    )
    expect(state.open.map((decision) => decision.id)).toEqual(['a#1', 'c#0'])
    expect(state.superseded.size).toBe(0)
  })

  it('compares trimmed, lowercased text with spaces collapsed', () => {
    expect(sameDecisionQuestion('  Drop  the OLD table now? ')).toBe('drop the old table now?')
  })
})

describe('decision answers in the sent message', () => {
  it('skips unanswered and blank answers, on one line each', () => {
    const open = openSessionDecisions([agent('a', A)], words)
    expect(decisionAnswersBlock(open, new Map([['a#1', '  Monday,\n after 10 ']]))).toBe(
      '> Switch tonight or Monday?\n\nMonday, after 10'
    )
    expect(decisionAnswersBlock(open, new Map([['a#0', '   ']]))).toBe('')
  })

  it('puts the answers before the typed text', () => {
    expect(withDecisionAnswers('Thanks!', '> Q?\n\nYes')).toBe('> Q?\n\nYes\n\nThanks!')
    expect(withDecisionAnswers('', '> Q?\n\nYes')).toBe('> Q?\n\nYes')
    expect(withDecisionAnswers('Thanks!', '')).toBe('Thanks!')
  })
})
