// Overhedge: the decisions already announced (or already open when this window started), kept in
// localStorage so a reload or a restart never notifies them again. Bounded: the newest chats and
// the newest ids of each.
export type SeenStorage = Pick<Storage, 'getItem' | 'setItem'>

export const DECISION_SEEN_STORAGE_KEY = 'overhedge.decisionAlerts.seen.v1'
const MAX_CHATS = 300
const MAX_IDS_PER_CHAT = 64

export type DecisionSeenSet = {
  has: (sessionId: string, decisionId: string) => boolean
  add: (sessionId: string, decisionIds: readonly string[]) => void
}

function load(storage: SeenStorage | null): Map<string, string[]> {
  try {
    const raw = storage?.getItem(DECISION_SEEN_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return new Map()
    }
    const entries = Object.entries(parsed as Record<string, unknown>).flatMap(([key, ids]) =>
      Array.isArray(ids)
        ? [[key, ids.filter((id): id is string => typeof id === 'string')] as const]
        : []
    )
    return new Map(entries.map(([key, ids]) => [key, [...ids]]))
  } catch {
    return new Map()
  }
}

export function createDecisionSeenSet(storage: SeenStorage | null): DecisionSeenSet {
  const seen = load(storage)
  const save = (): void => {
    try {
      storage?.setItem(DECISION_SEEN_STORAGE_KEY, JSON.stringify(Object.fromEntries(seen)))
    } catch {
      // A full or blocked storage only means a restart may announce an old decision once.
    }
  }
  return {
    has: (sessionId, decisionId) => seen.get(sessionId)?.includes(decisionId) === true,
    add: (sessionId, decisionIds) => {
      const before = seen.get(sessionId) ?? []
      const added = decisionIds.filter((id) => !before.includes(id))
      if (added.length === 0) {
        return
      }
      seen.delete(sessionId)
      seen.set(sessionId, [...before, ...added].slice(-MAX_IDS_PER_CHAT))
      while (seen.size > MAX_CHATS) {
        const oldest = seen.keys().next().value
        if (oldest === undefined) {
          break
        }
        seen.delete(oldest)
      }
      save()
    }
  }
}

export function browserSeenStorage(): SeenStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}
