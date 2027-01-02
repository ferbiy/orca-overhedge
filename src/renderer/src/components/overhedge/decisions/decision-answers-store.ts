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
// Of those, the answers that wait in a queued card (decision id -> answer): the cards show them as
// queued until the message is delivered.
const queuedByScope = new Map<string, ReadonlyMap<string, string>>()
const NONE_QUEUED: ReadonlyMap<string, string> = new Map()

export function readSentDecisionIds(scope: string): ReadonlySet<string> {
  return sentByScope.get(scope) ?? NONE_SENT
}

export function readQueuedDecisionAnswers(scope: string): ReadonlyMap<string, string> {
  return queuedByScope.get(scope) ?? NONE_QUEUED
}

/** Records sent decisions (id -> answer) and drops their answers in one change; `queued` when the
 *  host holds the message as a queued card rather than sending it now. */
export function markDecisionAnswersSent(
  scope: string,
  answered: ReadonlyMap<string, string>,
  queued = false
): void {
  if (answered.size === 0) {
    return
  }
  sentByScope.set(scope, new Set([...readSentDecisionIds(scope), ...answered.keys()]))
  if (queued) {
    queuedByScope.set(scope, new Map([...readQueuedDecisionAnswers(scope), ...answered]))
  }
  clearDecisionAnswers(scope, answered.keys())
  listeners.get(scope)?.forEach((listener) => listener())
}

/** Forgets sent ids no longer among the chat's decisions (the list was reset: delivered). */
export function pruneSentDecisionIds(scope: string, current: ReadonlySet<string>): void {
  const sent = sentByScope.get(scope)
  if (sent && ![...sent].every((id) => current.has(id))) {
    sentByScope.set(scope, new Set([...sent].filter((id) => current.has(id))))
  }
  const queued = queuedByScope.get(scope)
  if (queued && ![...queued.keys()].every((id) => current.has(id))) {
    queuedByScope.set(scope, new Map([...queued].filter(([id]) => current.has(id))))
    listeners.get(scope)?.forEach((listener) => listener())
  }
}

function useScopeStore<T>(scope: string | null, read: (scope: string) => T, none: T): T {
  const subscribeScope = useCallback(
    (listener: () => void) => (scope ? subscribe(scope, listener) : () => {}),
    [scope]
  )
  return useSyncExternalStore(subscribeScope, () => (scope ? read(scope) : none))
}

export function useSentDecisionIds(scope: string | null): ReadonlySet<string> {
  return useScopeStore(scope, readSentDecisionIds, NONE_SENT)
}

/** The chat's answers waiting in a queued card, live. */
export function useQueuedDecisionAnswers(scope: string | null): ReadonlyMap<string, string> {
  return useScopeStore(scope, readQueuedDecisionAnswers, NONE_QUEUED)
}

export function resetDecisionAnswersForTests(): void {
  answersByScope.clear()
  sentByScope.clear()
  queuedByScope.clear()
  listeners.clear()
}
