// Overhedge: whether a chat's decisions panel is folded into its chip, per chat (its composer draft
// scope), kept in localStorage so a reload or a restart keeps it. A folded chat also remembers the
// decisions it held when folded: any decision open now and not among them is new, so the chip
// stands out until the panel is opened again. A new decision never unfolds it. Only the most
// recently folded chats are kept (an index of them, oldest first); older folds are forgotten.
import { useCallback, useSyncExternalStore } from 'react'

const STORAGE_PREFIX = 'overhedge.decisionsCollapsed.'
/** The folded chats, oldest first: bounds the saved entries across chats. */
const INDEX_KEY = 'overhedge.decisionsCollapsedChats'
/** Folded chats remembered; folding one more forgets the one folded longest ago. */
export const COLLAPSED_CHATS_MAX = 100

export type DecisionsCollapse =
  | { collapsed: false }
  | { collapsed: true; seen: ReadonlySet<string> }

const EXPANDED: DecisionsCollapse = { collapsed: false }
const byScope = new Map<string, DecisionsCollapse>()
const listeners = new Map<string, Set<() => void>>()

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** The saved form: an array of seen ids means folded; anything else is open. */
export function parseDecisionsCollapse(raw: string | null | undefined): DecisionsCollapse {
  if (!raw) {
    return EXPANDED
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? {
          collapsed: true,
          seen: new Set(parsed.filter((id): id is string => typeof id === 'string'))
        }
      : EXPANDED
  } catch {
    return EXPANDED
  }
}

function load(scope: string): DecisionsCollapse {
  const cached = byScope.get(scope)
  if (cached) {
    return cached
  }
  let loaded = EXPANDED
  try {
    loaded = parseDecisionsCollapse(storage()?.getItem(STORAGE_PREFIX + scope))
  } catch {
    // An unreadable saved copy starts open.
  }
  // Open is the shared default: only folded chats take room in memory.
  if (loaded.collapsed) {
    byScope.set(scope, loaded)
  }
  return loaded
}

function readIndex(store: Storage): string[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(INDEX_KEY) ?? '[]')
    return Array.isArray(parsed)
      ? parsed.filter((scope): scope is string => typeof scope === 'string')
      : []
  } catch {
    return []
  }
}

/** Moves `scope` to the newest end of the index (or drops it) and forgets the oldest folds. */
function updateIndex(store: Storage, scope: string, folded: boolean): string[] {
  const index = readIndex(store).filter((entry) => entry !== scope)
  if (folded) {
    index.push(scope)
  }
  const evicted = index.splice(0, Math.max(0, index.length - COLLAPSED_CHATS_MAX))
  for (const old of evicted) {
    store.removeItem(STORAGE_PREFIX + old)
  }
  store.setItem(INDEX_KEY, JSON.stringify(index))
  return evicted
}

function notify(scope: string): void {
  listeners.get(scope)?.forEach((listener) => listener())
}

function save(scope: string, next: DecisionsCollapse): void {
  if (next.collapsed) {
    byScope.set(scope, next)
  } else {
    byScope.delete(scope)
  }
  let evicted: string[] = []
  try {
    const store = storage()
    if (store) {
      // Every id open at the fold is kept: cutting any would show it as new after a reload.
      if (next.collapsed) {
        store.setItem(STORAGE_PREFIX + scope, JSON.stringify([...next.seen]))
      } else {
        store.removeItem(STORAGE_PREFIX + scope)
      }
      evicted = updateIndex(store, scope, next.collapsed)
    }
  } catch {
    // Memory still holds the state for this run.
  }
  notify(scope)
  for (const old of evicted) {
    if (byScope.delete(old)) {
      notify(old)
    }
  }
}

export function readDecisionsCollapse(scope: string): DecisionsCollapse {
  return load(scope)
}

/** Folds the panel; the decisions open now count as seen. */
export function collapseDecisions(scope: string, openIds: Iterable<string>): void {
  save(scope, { collapsed: true, seen: new Set(openIds) })
}

export function expandDecisions(scope: string): void {
  if (load(scope).collapsed) {
    save(scope, EXPANDED)
  }
}

/** The open decisions a folded chat has not seen yet, in order. */
export function unseenDecisionIds(
  state: DecisionsCollapse,
  openIds: readonly string[]
): readonly string[] {
  return state.collapsed ? openIds.filter((id) => !state.seen.has(id)) : []
}

export function useDecisionsCollapse(scope: string | null): DecisionsCollapse {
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
  return useSyncExternalStore(subscribe, () => (scope ? load(scope) : EXPANDED))
}

export function resetDecisionsCollapseForTests(): void {
  byScope.clear()
  listeners.clear()
}
