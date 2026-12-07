import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentJournalRenderItem } from '../../shared/agent-session/journal/agent-session-journal-types'
import {
  type DecisionReads,
  openDecisionsOnHost,
  readOpenDecisions,
  resetOpenDecisionsCacheForTests
} from './open-decisions-rpc'

function row(
  itemId: string,
  sequence: number,
  role: 'user' | 'assistant',
  text: string
): AgentJournalRenderItem {
  return {
    itemId,
    revision: 0,
    sequence,
    observedAt: sequence,
    body: { kind: 'message', role, blocks: [{ type: 'text', text }] },
    turnScope: { kind: 'thread' }
  }
}

const ASK = [
  'Two things to settle.',
  '',
  '> [!DECISION]',
  '> Drop the old table now?',
  '> - Drop now',
  '> - Keep 30 days',
  '',
  '> [!DECISION]',
  '> Which region?'
].join('\n')

function reads(items: AgentJournalRenderItem[]) {
  const state = { items, sequence: items.length }
  return {
    state,
    cursor: vi.fn(async () => ({ epoch: 'e1', sequence: state.sequence })),
    pendingSubmissions: vi.fn(async () => []),
    continuationContext: vi.fn(async () => ({
      cursor: { epoch: 'e1', sequence: state.sequence },
      items: state.items,
      submissions: [],
      continued: [],
      truncated: false
    }))
  }
}

describe('open decisions on the host', () => {
  beforeEach(() => resetOpenDecisionsCacheForTests())

  it('lists the agent messages decisions since the person spoke, with stable ids', async () => {
    const journal = reads([row('u1', 1, 'user', 'Plan the move'), row('a1', 2, 'assistant', ASK)])
    const result = await readOpenDecisions(journal, 's1')
    expect(result.sessionId).toBe('s1')
    expect(result.open.map((decision) => decision.question)).toEqual([
      'Drop the old table now?',
      'Which region?'
    ])
    expect(result.open.map((decision) => decision.id)).toEqual([
      `${result.open[0]?.messageId}#0`,
      `${result.open[0]?.messageId}#1`
    ])
  })

  it('clears them once the person answers', async () => {
    const journal = reads([row('u1', 1, 'user', 'Plan the move'), row('a1', 2, 'assistant', ASK)])
    expect((await readOpenDecisions(journal, 's1')).open).toHaveLength(2)
    journal.state.items = [...journal.state.items, row('u2', 3, 'user', '> Which region?\n\nEU')]
    journal.state.sequence = 3
    expect((await readOpenDecisions(journal, 's1')).open).toEqual([])
  })

  it('reads the journal again only when the chat moved', async () => {
    const journal = reads([row('a1', 1, 'assistant', ASK)])
    await readOpenDecisions(journal, 's1')
    await readOpenDecisions(journal, 's1')
    expect(journal.continuationContext).toHaveBeenCalledTimes(1)
    journal.state.items = [...journal.state.items, row('a2', 2, 'assistant', 'More words.')]
    journal.state.sequence = 2
    await readOpenDecisions(journal, 's1')
    expect(journal.continuationContext).toHaveBeenCalledTimes(2)
  })

  it('shortens a long question', async () => {
    const long = `> [!DECISION]\n> ${'word '.repeat(200)}?`
    const result = await readOpenDecisions(reads([row('a1', 1, 'assistant', long)]), 's1')
    expect(result.open[0]?.question.length).toBe(300)
    expect(result.open[0]?.question.endsWith('...')).toBe(true)
  })

  it('answers nothing for a chat this host does not keep', async () => {
    const journalReads = vi.fn(async (_sessionId: string): Promise<DecisionReads> => {
      throw new Error('a chat this host does not keep is never read')
    })
    const host = { deps: { store: { getRecord: () => undefined } }, journalReads }
    expect(await openDecisionsOnHost(host, 'gone')).toEqual({
      sessionId: 'gone',
      open: []
    })
    expect(journalReads).not.toHaveBeenCalled()
  })
})
