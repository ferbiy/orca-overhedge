import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionDecision } from '../../../../../shared/overhedge-decisions/decision-session'
import { withDecisionAnswersSend } from './decision-answers-send'
import {
  readDecisionAnswers,
  readSentDecisionIds,
  resetDecisionAnswersForTests,
  setDecisionAnswer
} from './decision-answers-store'

const SCOPE = 'send-test'
const OPEN: SessionDecision[] = [
  { id: 'a#0', messageId: 'a', index: 0, number: 1, question: 'Drop it?', options: [] },
  { id: 'b#0', messageId: 'b', index: 0, number: 2, question: 'Publish?', options: [] }
]

beforeEach(() => {
  resetDecisionAnswersForTests()
})

describe('withDecisionAnswersSend', () => {
  it('sends the typed text untouched when nothing is answered', () => {
    const send = vi.fn(() => true as const)
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('Hello', [])
    expect(send).toHaveBeenCalledWith('Hello', [], undefined)
  })

  it('puts the answers before the typed text and drops them once admitted', () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    setDecisionAnswer(SCOPE, 'b#0', 'Later')
    const send = vi.fn(() => 'queued' as const)
    const request = { alternate: true as const }
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('Thanks', [], request)
    expect(send).toHaveBeenCalledWith(
      '> Drop it?\n\nYes\n\n> Publish?\n\nLater\n\nThanks',
      [],
      request
    )
    expect(readDecisionAnswers(SCOPE).size).toBe(0)
    expect([...readSentDecisionIds(SCOPE)]).toEqual(['a#0', 'b#0'])
  })

  it('keeps the answers when the host refuses the message', async () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    const send = vi.fn(() => Promise.resolve(false))
    await withDecisionAnswersSend(send, SCOPE, () => OPEN)('', [])
    expect(send).toHaveBeenCalledWith('> Drop it?\n\nYes', [], undefined)
    expect(readDecisionAnswers(SCOPE).get('a#0')).toBe('Yes')
    expect(readSentDecisionIds(SCOPE).size).toBe(0)
  })

  it('sends a slash command as typed', () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    const send = vi.fn(() => true as const)
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('/compact', [])
    expect(send).toHaveBeenCalledWith('/compact', [], undefined)
    expect(readDecisionAnswers(SCOPE).get('a#0')).toBe('Yes')
  })

  it('leaves out an answer to a decision that is no longer open', () => {
    setDecisionAnswer(SCOPE, 'old#0', 'Stale')
    const send = vi.fn(() => true as const)
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('Hi', [])
    expect(send).toHaveBeenCalledWith('Hi', [], undefined)
  })
})
