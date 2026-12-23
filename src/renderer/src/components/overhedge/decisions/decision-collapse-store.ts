// Overhedge: what is folded among a chat's decisions, kept in localStorage so a reload or a restart
// keeps it. Two kinds share one bounded store:
// - The decisions panel folded into its chip, per chat (its composer draft scope). A folded chat also
//   remembers the decisions it held when folded: any decision open now and not among them is new, so
//   the chip stands out until the panel is opened again. A new decision never unfolds it.
// - One decision's card in a message folded to a line, per decision. Only a choice that differs from
//   the card's default (answered: folded, waiting: open) is saved.
// Each kind keeps only its most recent entries (an index of them, oldest first); older are forgotten.
import { useCallback, useSyncExternalStore } from 'react'

/** Folded chats remembered; folding one more forgets the one folded longest ago. */
export const COLLAPSED_CHATS_MAX = 100
/** Cards whose fold was chosen by hand; one more forgets the one chosen longest ago. */
export const CARD_FOLDS_MAX = 300

export type DecisionsCollapse =
  | { collapsed: false }
  | { collapsed: true; seen: ReadonlySet<string> }

const EXPANDED: DecisionsCollapse = { collapsed: false }

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

type RememberedStore<T> = {
  read: (key: string) => T | null
  /** null forgets the entry. */
  save: (key: string, value: T | null) => void
  subscribe: (key: string, listener: () => void) => () => void
  reset: () => void
}

/** Values by key, one localStorage entry each, plus an index (oldest first) that bounds them. */
function createRememberedStore<T>({
  prefix,
  indexKey,
  max,
  parse,
  serialize
}: {
  prefix: string
  indexKey: string
  max: number
  parse: (raw: string | null) => T | null
  serialize: (value: T) => string
}): RememberedStore<T> {
  const byKey = new Map<string, T>()
  const listeners = new Map<string, Set<() => void>>()

  function read(key: string): T | null {
    const cached = byKey.get(key)
    if (cached !== undefined) {
      return cached
    }
    let loaded: T | null = null
    try {
      loaded = parse(storage()?.getItem(prefix + key) ?? null)
    } catch {
      // An unreadable saved copy counts as none.
    }
    // The default takes no room in memory.
    if (loaded !== null) {
      byKey.set(key, loaded)
    }
    return loaded
  }

  function readIndex(store: Storage): string[] {
    try {
      const parsed: unknown = JSON.parse(store.getItem(indexKey) ?? '[]')
      return Array.isArray(parsed)
        ? parsed.filter((key): key is string => typeof key === 'string')
        : []
    } catch {
      return []
    }
  }

  /** Moves `key` to the newest end of the index (or drops it) and forgets the oldest entries. */
  function updateIndex(store: Storage, key: string, kept: boolean): string[] {
    const index = readIndex(store).filter((entry) => entry !== key)
    if (kept) {
      index.push(key)
    }
    const evicted = index.splice(0, Math.max(0, index.length - max))
    for (const old of evicted) {
      store.removeItem(prefix + old)
    }
    store.setItem(indexKey, JSON.stringify(index))
    return evicted
  }

  function notify(key: string): void {
    listeners.get(key)?.forEach((listener) => listener())
  }

  function save(key: string, value: T | null): void {
    if (value === null) {
      byKey.delete(key)
    } else {
      byKey.set(key, value)
    }
    let evicted: string[] = []
    try {
      const store = storage()
      if (store) {
        if (value === null) {
          store.removeItem(prefix + key)
        } else {
          store.setItem(prefix + key, serialize(value))
        }
        evicted = updateIndex(store, key, value !== null)
      }
    } catch {
      // Memory still holds the state for this run.
    }
    notify(key)
    for (const old of evicted) {
      if (byKey.delete(old)) {
        notify(old)
      }
    }
  }

  function subscribe(key: string, listener: () => void): () => void {
    const set = listeners.get(key) ?? new Set()
    set.add(listener)
    listeners.set(key, set)
    return () => {
      set.delete(listener)
      if (set.size === 0) {
        listeners.delete(key)
      }
    }
  }

  return {
    read,
    save,
    subscribe,
    reset: () => {
      byKey.clear()
      listeners.clear()
    }
  }
}

function useRemembered<T>(store: RememberedStore<T>, key: string | null): T | null {
  const subscribe = useCallback(
    (listener: () => void) => (key ? store.subscribe(key, listener) : () => {}),
    [key, store]
  )
  return useSyncExternalStore(subscribe, () => (key ? store.read(key) : null))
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

type FoldedChat = Extract<DecisionsCollapse, { collapsed: true }>

const foldedChats = createRememberedStore<FoldedChat>({
  prefix: 'overhedge.decisionsCollapsed.',
  indexKey: 'overhedge.decisionsCollapsedChats',
  max: COLLAPSED_CHATS_MAX,
  parse: (raw) => {
    const state = parseDecisionsCollapse(raw)
    return state.collapsed ? state : null
  },
  // Every id open at the fold is kept: cutting any would show it as new after a reload.
  serialize: (state) => JSON.stringify([...state.seen])
})

export function readDecisionsCollapse(scope: string): DecisionsCollapse {
  return foldedChats.read(scope) ?? EXPANDED
}

/** Folds the panel; the decisions open now count as seen. */
export function collapseDecisions(scope: string, openIds: Iterable<string>): void {
  foldedChats.save(scope, { collapsed: true, seen: new Set(openIds) })
}

export function expandDecisions(scope: string): void {
  if (foldedChats.read(scope)) {
    foldedChats.save(scope, null)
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
  return useRemembered(foldedChats, scope) ?? EXPANDED
}

export type DecisionCardFold = 'folded' | 'open'

const cardFolds = createRememberedStore<DecisionCardFold>({
  prefix: 'overhedge.decisionCardFold.',
  indexKey: 'overhedge.decisionCardFolds',
  max: CARD_FOLDS_MAX,
  parse: (raw) => (raw === 'folded' || raw === 'open' ? raw : null),
  serialize: (fold) => fold
})

const cardKey = (scope: string, decisionId: string): string => `${scope}/${decisionId}`

/** The person's own choice for a card; null while it follows its default. */
export function readDecisionCardFold(scope: string, decisionId: string): DecisionCardFold | null {
  return cardFolds.read(cardKey(scope, decisionId))
}

/** Folds or unfolds one card by hand; a choice equal to the card's default is not kept. */
export function setDecisionCardFold(
  scope: string,
  decisionId: string,
  fold: DecisionCardFold,
  byDefault: DecisionCardFold
): void {
  cardFolds.save(cardKey(scope, decisionId), fold === byDefault ? null : fold)
}

export function useDecisionCardFold(scope: string, decisionId: string): DecisionCardFold | null {
  return useRemembered(cardFolds, cardKey(scope, decisionId))
}

export function resetDecisionsCollapseForTests(): void {
  foldedChats.reset()
  cardFolds.reset()
}
