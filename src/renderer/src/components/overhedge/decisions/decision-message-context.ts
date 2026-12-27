// Overhedge: the decision scope of one assistant message, read by its decision cards.
import { createContext, useContext } from 'react'
import type { ParsedDecision } from '../../../../../shared/overhedge-decisions/decision-grammar'

export type DecisionMessageScope = {
  messageId: string
  decisions: readonly ParsedDecision[]
  /** The chat's composer draft scope: keys its answers and its open decisions. */
  draftScopeKey: string
}

export const DecisionMessageScopeContext = createContext<DecisionMessageScope | null>(null)

export function useDecisionMessageScope(): DecisionMessageScope | null {
  return useContext(DecisionMessageScopeContext)
}
