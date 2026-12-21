// Overhedge: whether a chat's decisions panel is folded into its chip, per chat (its composer draft
// scope), kept in localStorage so a reload or a restart keeps it. A folded chat also remembers the
// decisions it held when folded: any decision open now and not among them is new, so the chip
// stands out until the panel is opened again. A new decision never unfolds it.
import { useCallback, useSyncExternalStore } from 'react'

const STORAGE_PREFIX = 'overhedge.decisionsCollapsed.'
/** Seen ids kept per chat; older ones beyond this are dropped (they are long answered). */
const SEEN_MAX = 200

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
  byScope.set(scope, loaded)
  return loaded
}

function save(scope: string, next: DecisionsCollapse): void {
  byScope.set(scope, next)
  try {
    const store = storage()
    if (next.collapsed) {
      store?.setItem(STORAGE_PREFIX + scope, JSON.stringify([...next.seen].slice(-SEEN_MAX)))
    } else {
      store?.removeItem(STORAGE_PREFIX + scope)
    }
  } catch {
    // Memory still holds the state for this run.
  }
  listeners.get(scope)?.forEach((listener) => listener())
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
