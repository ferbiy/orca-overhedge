import { describe, expect, it } from 'vitest'
import {
  answeredDecisionNumbers,
  decisionAnswerInDraft,
  withDecisionAnswer,
  withDecisionPrompt
} from './decision-draft'

describe('withDecisionAnswer', () => {
  it('starts an empty draft with the answer line', () => {
    expect(withDecisionAnswer('', 1, 'Drop now')).toBe('1. Drop now')
  })

  it('adds a line per decision, building one reply', () => {
    const one = withDecisionAnswer('', 1, 'Drop now')
    expect(withDecisionAnswer(one, 2, 'Monday')).toBe('1. Drop now\n2. Monday')
  })

  it("replaces the same decision's line instead of adding another", () => {
    const draft = '1. Drop now\n2. Monday'
    expect(withDecisionAnswer(draft, 1, 'Keep 30 days')).toBe('1. Keep 30 days\n2. Monday')
  })

  it('keeps what the person typed and appends after it', () => {
    expect(withDecisionAnswer('Thanks, looks good.\n\n', 1, 'Drop now')).toBe(
      'Thanks, looks good.\n1. Drop now'
    )
  })

  it('fills an empty line left by Other', () => {
    expect(withDecisionAnswer('1. \n2. Monday', 1, 'Drop now')).toBe('1. Drop now\n2. Monday')
  })

  it('writes the answer on one line', () => {
    expect(withDecisionAnswer('', 3, '  Keep\n 30 days ')).toBe('3. Keep 30 days')
  })
})

describe('withDecisionPrompt', () => {
  it('adds an empty numbered line to type into', () => {
    expect(withDecisionPrompt('', 1)).toBe('1. ')
    expect(withDecisionPrompt('1. Drop now', 2)).toBe('1. Drop now\n2. ')
  })

  it('keeps an existing line for that decision', () => {
    expect(withDecisionPrompt('1. Drop now', 1)).toBe('1. Drop now')
  })

  it('keeps an earlier empty line when another decision is answered after it', () => {
    const prompted = withDecisionPrompt('', 1)
    expect(withDecisionAnswer(prompted, 2, 'Monday')).toBe('1. \n2. Monday')
  })
})

describe('answeredDecisionNumbers', () => {
  it('counts lines with an answer, in either list style', () => {
    expect([...answeredDecisionNumbers('1. Drop now\nsome text\n3) Monday\n2. ')]).toEqual([1, 3])
  })

  it('is empty for a draft without answer lines', () => {
    expect(answeredDecisionNumbers('Looks good').size).toBe(0)
  })
})

describe('decisionAnswerInDraft', () => {
  it("reads a decision's answer, or null", () => {
    expect(decisionAnswerInDraft('1. Drop now\n2. Monday', 2)).toBe('Monday')
    expect(decisionAnswerInDraft('1. ', 1)).toBeNull()
    expect(decisionAnswerInDraft('', 1)).toBeNull()
  })
})
