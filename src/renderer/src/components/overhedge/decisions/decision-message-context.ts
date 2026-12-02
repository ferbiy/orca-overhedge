// Overhedge: the decision scope of one assistant message, read by its decision cards.
import { createContext, useContext } from 'react'
import type { ParsedDecision } from '../../../../../shared/overhedge-decisions/decision-grammar'

export type DecisionMessageScope = {
  messageId: string
  decisions: readonly ParsedDecision[]
  /** The chat composer's draft the answers go into. */
  draftScopeKey: string
}

export const DecisionMessageScopeContext = createContext<DecisionMessageScope | null>(null)

export function useDecisionMessageScope(): DecisionMessageScope | null {
  return useContext(DecisionMessageScopeContext)
}

/** The card's DOM id, which the bar's "Show" scrolls to. */
export function decisionCardKey(messageId: string, number: number): string {
  return `${messageId}:${number}`
}
