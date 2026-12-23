// Overhedge: a chat's open decisions, computed once from its messages by the composer (which holds
// them) and read by every decision card in the transcript, so a card and the answers panel always
// show the same number for the same decision.
import { useCallback, useSyncExternalStore } from 'react'
import type { SessionDecision } from '../../../../../shared/overhedge-decisions/decision-session'

const NONE: readonly SessionDecision[] = []

const NO_SUPERSEDED: ReadonlyMap<string, string> = new Map()

const openByScope = new Map<string, readonly SessionDecision[]>()
const supersededByScope = new Map<string, ReadonlyMap<string, string>>()
const keyByScope = new Map<string, string>()
const listeners = new Map<string, Set<() => void>>()

function identity(
  decisions: readonly SessionDecision[],
  superseded: ReadonlyMap<string, string>
): string {
  const open = decisions.map((decision) => `${decision.id}=${decision.number}`).join('|')
  return `${open}/${[...superseded].map(([old, newer]) => `${old}>${newer}`).join('|')}`
}

/** Publishes the chat's open decisions, and the ones asked again later (old id -> newer id); an
 *  equal state changes nothing. */
export function publishOpenDecisions(
  scope: string,
  decisions: readonly SessionDecision[],
  superseded: ReadonlyMap<string, string> = NO_SUPERSEDED
): void {
  const key = identity(decisions, superseded)
  if (keyByScope.get(scope) === key) {
    return
  }
  keyByScope.set(scope, key)
  openByScope.set(scope, decisions)
  supersededByScope.set(scope, superseded)
  listeners.get(scope)?.forEach((listener) => listener())
}

export function readOpenDecisions(scope: string): readonly SessionDecision[] {
  return openByScope.get(scope) ?? NONE
}

function useScopeSubscription(scope: string | null): (listener: () => void) => () => void {
  return useCallback(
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
}

export function useOpenDecisions(scope: string | null): readonly SessionDecision[] {
  return useSyncExternalStore(useScopeSubscription(scope), () =>
    scope ? readOpenDecisions(scope) : NONE
  )
}

/** Whether the chat's open decisions are known yet: until then a card cannot tell open from past. */
export function useOpenDecisionsKnown(scope: string | null): boolean {
  return useSyncExternalStore(useScopeSubscription(scope), () =>
    scope ? openByScope.has(scope) : false
  )
}

/** Open decisions asked again later in the chat: old id -> the newer id. */
export function useSupersededDecisions(scope: string | null): ReadonlyMap<string, string> {
  return useSyncExternalStore(useScopeSubscription(scope), () =>
    scope ? (supersededByScope.get(scope) ?? NO_SUPERSEDED) : NO_SUPERSEDED
  )
}

export function resetOpenDecisionsForTests(): void {
  openByScope.clear()
  supersededByScope.clear()
  keyByScope.clear()
  listeners.clear()
}
