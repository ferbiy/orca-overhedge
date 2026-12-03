// Overhedge: the person's answers to a chat's decisions, keyed by the decision's stable id
// (`<messageId>#<index>`), one map per chat (its composer draft scope). Kept in memory and, where
// the browser allows, in localStorage, so a reload or a restart keeps answers not yet sent.
import { useCallback, useSyncExternalStore } from 'react'

const STORAGE_PREFIX = 'overhedge.decisionAnswers.'
const EMPTY: ReadonlyMap<string, string> = new Map()

const answersByScope = new Map<string, ReadonlyMap<string, string>>()
const listeners = new Map<string, Set<() => void>>()

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function load(scope: string): ReadonlyMap<string, string> {
  const cached = answersByScope.get(scope)
  if (cached) {
    return cached
  }
  let loaded: ReadonlyMap<string, string> = EMPTY
  try {
    const raw = storage()?.getItem(STORAGE_PREFIX + scope)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      loaded = new Map(
        Object.entries(parsed).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      )
    }
  } catch {
    // An unreadable saved copy starts empty.
  }
  answersByScope.set(scope, loaded)
  return loaded
}

function save(scope: string, next: ReadonlyMap<string, string>): void {
  answersByScope.set(scope, next)
  try {
    const store = storage()
    if (next.size === 0) {
      store?.removeItem(STORAGE_PREFIX + scope)
    } else {
      store?.setItem(STORAGE_PREFIX + scope, JSON.stringify(Object.fromEntries(next)))
    }
  } catch {
    // Memory still holds the answers for this run.
  }
  listeners.get(scope)?.forEach((listener) => listener())
}

export function readDecisionAnswers(scope: string): ReadonlyMap<string, string> {
  return load(scope)
}

/** Sets one decision's answer; an empty string keeps the row open for typing. */
export function setDecisionAnswer(scope: string, id: string, answer: string): void {
  const current = load(scope)
  if (current.get(id) === answer) {
    return
  }
  const next = new Map(current)
  next.set(id, answer)
  save(scope, next)
}

export function removeDecisionAnswer(scope: string, id: string): void {
  const current = load(scope)
  if (!current.has(id)) {
    return
  }
  const next = new Map(current)
  next.delete(id)
  save(scope, next)
}

/** Drops the given answers (sent ones), or every answer of the chat. */
export function clearDecisionAnswers(scope: string, ids?: Iterable<string>): void {
  const current = load(scope)
  if (current.size === 0) {
    return
  }
  if (!ids) {
    save(scope, EMPTY)
    return
  }
  const next = new Map(current)
  for (const id of ids) {
    next.delete(id)
  }
  if (next.size !== current.size) {
    save(scope, next)
  }
}

function subscribe(scope: string, listener: () => void): () => void {
  const set = listeners.get(scope) ?? new Set()
  set.add(listener)
  listeners.set(scope, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) {
      listeners.delete(scope)
    }
  }
}

/** The chat's answers, live; empty without a scope. */
export function useDecisionAnswers(scope: string | null): ReadonlyMap<string, string> {
  const subscribeScope = useCallback(
    (listener: () => void) => (scope ? subscribe(scope, listener) : () => {}),
    [scope]
  )
  return useSyncExternalStore(subscribeScope, () => (scope ? load(scope) : EMPTY))
}

// Decisions whose answers left in a message that is not in the transcript yet (a queued card): they
// stay out of the open list until the person's message is delivered, which resets the list anyway.
const sentByScope = new Map<string, ReadonlySet<string>>()
const NONE_SENT: ReadonlySet<string> = new Set()

export function readSentDecisionIds(scope: string): ReadonlySet<string> {
  return sentByScope.get(scope) ?? NONE_SENT
}

/** Records sent decisions and drops their answers in one change. */
export function markDecisionAnswersSent(scope: string, ids: readonly string[]): void {
  if (ids.length === 0) {
    return
  }
  sentByScope.set(scope, new Set([...readSentDecisionIds(scope), ...ids]))
  clearDecisionAnswers(scope, ids)
  listeners.get(scope)?.forEach((listener) => listener())
}

/** Forgets sent ids no longer among the chat's decisions (the list was reset). */
export function pruneSentDecisionIds(scope: string, current: ReadonlySet<string>): void {
  const sent = sentByScope.get(scope)
  if (!sent || [...sent].every((id) => current.has(id))) {
    return
  }
  sentByScope.set(scope, new Set([...sent].filter((id) => current.has(id))))
}

export function useSentDecisionIds(scope: string | null): ReadonlySet<string> {
  const subscribeScope = useCallback(
    (listener: () => void) => (scope ? subscribe(scope, listener) : () => {}),
    [scope]
  )
  return useSyncExternalStore(subscribeScope, () =>
    scope ? readSentDecisionIds(scope) : NONE_SENT
  )
}

export function resetDecisionAnswersForTests(): void {
  answersByScope.clear()
  sentByScope.clear()
  listeners.clear()
}
