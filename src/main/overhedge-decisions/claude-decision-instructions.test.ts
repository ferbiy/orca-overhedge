import { describe, expect, it } from 'vitest'
import {
  CLAUDE_DECISION_INSTRUCTIONS,
  withClaudeDecisionInstructions
} from './claude-decision-instructions'
import { parseDecisions } from '../../shared/overhedge-decisions/decision-grammar'

describe('withClaudeDecisionInstructions', () => {
  it("adds the guidance after the chat's own instructions", () => {
    expect(withClaudeDecisionInstructions('Own rules.')).toBe(
      `Own rules.\n\n${CLAUDE_DECISION_INSTRUCTIONS}`
    )
    expect(withClaudeDecisionInstructions(null)).toBe(CLAUDE_DECISION_INSTRUCTIONS)
  })

  it('teaches a block the chat reads as a decision', () => {
    expect(parseDecisions(CLAUDE_DECISION_INSTRUCTIONS)).toEqual([
      {
        number: 1,
        line: 6,
        question: 'Drop the old users_old table now, or keep it 30 days?',
        options: ['Drop now', 'Keep 30 days']
      }
    ])
  })
})
