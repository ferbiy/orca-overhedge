// Overhedge: how many decisions each chat waits on, for the sidebar. A chat's host answers for
// every chat (decision-alerts-tracker); an open chat's composer publishes its own live count, which
// wins while it is mounted (it already knows an answer the person is sending). Keyed by session id.
import { useCallback, useSyncExternalStore } from 'react'
import type { OverhedgeOpenDecision } from '../../../../../shared/rpc-contract/overhedge-open-decisions-params'

const NONE: readonly OverhedgeOpenDecision[] = []

const hostOpen = new Map<string, readonly OverhedgeOpenDecision[]>()
const localCount = new Map<string, number>()
const listeners = new Map<string, Set<() => void>>()

function changed(sessionId: string): void {
  listeners.get(sessionId)?.forEach((listener) => listener())
}

/** The host's answer for a chat; null forgets it (an old server, a closed chat). */
export function publishHostDecisions(
  sessionId: string,
  open: readonly OverhedgeOpenDecision[] | null
): void {
  const before = hostOpen.get(sessionId)
  if (open === null || open.length === 0) {
    if (before === undefined) {
      return
    }
    hostOpen.delete(sessionId)
  } else {
    if (before && before.map((d) => d.id).join('|') === open.map((d) => d.id).join('|')) {
      return
    }
    hostOpen.set(sessionId, open)
  }
  changed(sessionId)
}

export function readHostDecisions(sessionId: string): readonly OverhedgeOpenDecision[] {
  return hostOpen.get(sessionId) ?? NONE
}

/** The open chat's own count; null when its composer goes away. */
export function publishLocalDecisionCount(sessionId: string, count: number | null): void {
  if ((localCount.get(sessionId) ?? null) === count) {
    return
  }
  if (count === null) {
    localCount.delete(sessionId)
  } else {
    localCount.set(sessionId, count)
  }
  changed(sessionId)
}

export function readDecisionCount(sessionId: string): number {
  return localCount.get(sessionId) ?? hostOpen.get(sessionId)?.length ?? 0
}

export function subscribeDecisionCount(sessionId: string, listener: () => void): () => void {
  const set = listeners.get(sessionId) ?? new Set()
  set.add(listener)
  listeners.set(sessionId, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) {
      listeners.delete(sessionId)
    }
  }
}

export function useDecisionCount(sessionId: string | null): number {
  const subscribe = useCallback(
    (listener: () => void) => (sessionId ? subscribeDecisionCount(sessionId, listener) : () => {}),
    [sessionId]
  )
  return useSyncExternalStore(subscribe, () => (sessionId ? readDecisionCount(sessionId) : 0))
}

/** How many decisions a set of chats waits on in all (a collapsed workspace card's pill). */
export function useDecisionTotal(sessionIds: readonly string[]): number {
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = sessionIds.map((sessionId) => subscribeDecisionCount(sessionId, listener))
      return () => stops.forEach((stop) => stop())
    },
    [sessionIds]
  )
  return useSyncExternalStore(subscribe, () =>
    sessionIds.reduce((total, sessionId) => total + readDecisionCount(sessionId), 0)
  )
}

export function resetDecisionAlertsStoreForTests(): void {
  hostOpen.clear()
  localCount.clear()
  listeners.clear()
}
