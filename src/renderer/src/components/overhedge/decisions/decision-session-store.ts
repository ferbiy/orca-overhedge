// Overhedge: a chat's open decisions, computed once from its messages by the composer (which holds
// them) and read by every decision card in the transcript, so a card and the answers panel always
// show the same number for the same decision.
import { useCallback, useSyncExternalStore } from 'react'
import type { SessionDecision } from '../../../../../shared/overhedge-decisions/decision-session'

const NONE: readonly SessionDecision[] = []

const openByScope = new Map<string, readonly SessionDecision[]>()
const keyByScope = new Map<string, string>()
const listeners = new Map<string, Set<() => void>>()

function identity(decisions: readonly SessionDecision[]): string {
  return decisions.map((decision) => `${decision.id}=${decision.number}`).join('|')
}

/** Publishes the chat's open decisions; a list equal to the last one changes nothing. */
export function publishOpenDecisions(scope: string, decisions: readonly SessionDecision[]): void {
  const key = identity(decisions)
  if (keyByScope.get(scope) === key) {
    return
  }
  keyByScope.set(scope, key)
  openByScope.set(scope, decisions)
  listeners.get(scope)?.forEach((listener) => listener())
}

export function readOpenDecisions(scope: string): readonly SessionDecision[] {
  return openByScope.get(scope) ?? NONE
}

export function useOpenDecisions(scope: string | null): readonly SessionDecision[] {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!scope) {
        return () => {}
      }
      const set = listeners.get(scope) ?? new Set()
      set.add(listener)
      listeners.set(scope, set)
      return () => {
        set.delete(listener)
        if (set.size === 0) {
          listeners.delete(scope)
        }
      }
    },
    [scope]
  )
  return useSyncExternalStore(subscribe, () => (scope ? readOpenDecisions(scope) : NONE))
}

export function resetOpenDecisionsForTests(): void {
  openByScope.clear()
  keyByScope.clear()
  listeners.clear()
}
