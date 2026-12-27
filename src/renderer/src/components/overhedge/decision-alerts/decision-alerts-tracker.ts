// Overhedge: keeps each chat's open decisions current and finds the new ones.
//
// - The first read of a chat in this window only records what is open (nothing is announced after a
//   start or a reload; decisions already announced stay recorded in the seen-set).
// - Every later read announces the decisions it has not seen yet, once, then records them.
// - Reads of one chat never overlap: a request during a read runs once after it.
// - A host that answers `method_not_found` (an older Orca) is left alone: no count, no alerts.
import type {
  OverhedgeOpenDecision,
  OverhedgeOpenDecisions
} from '../../../../../shared/rpc-contract/overhedge-open-decisions-params'
import type { DecisionSeenSet } from './decision-alerts-seen'

export type DecisionRead =
  | { kind: 'answer'; value: OverhedgeOpenDecisions }
  | { kind: 'unsupported' }
  | { kind: 'unreachable'; error: string }

export type TrackedChat<C> = { sessionId: string; context: C }

export type DecisionAlertsTrackerDeps<C> = {
  read: (chat: TrackedChat<C>) => Promise<DecisionRead>
  /** False for a host known to predate the read. */
  supported: (chat: TrackedChat<C>) => boolean
  seen: DecisionSeenSet
  publish: (sessionId: string, open: readonly OverhedgeOpenDecision[] | null) => void
  announce: (
    chat: TrackedChat<C>,
    fresh: readonly OverhedgeOpenDecision[],
    open: readonly OverhedgeOpenDecision[]
  ) => void
}

export type DecisionAlertsTracker<C> = {
  refresh: (chat: TrackedChat<C>) => Promise<void>
  /** The chat left this window (its tab closed): forget its count. */
  forget: (sessionId: string) => void
}

export function createDecisionAlertsTracker<C>(
  deps: DecisionAlertsTrackerDeps<C>
): DecisionAlertsTracker<C> {
  const seeded = new Set<string>()
  const running = new Map<string, Promise<void>>()
  const again = new Map<string, TrackedChat<C>>()

  const readOnce = async (chat: TrackedChat<C>): Promise<void> => {
    if (!deps.supported(chat)) {
      deps.publish(chat.sessionId, null)
      return
    }
    const result = await deps.read(chat)
    if (result.kind === 'unsupported') {
      deps.publish(chat.sessionId, null)
      return
    }
    if (result.kind !== 'answer') {
      // Keep the last count; the next edge reads again.
      return
    }
    const open = result.value.open
    deps.publish(chat.sessionId, open)
    const ids = open.map((decision) => decision.id)
    if (!seeded.has(chat.sessionId)) {
      seeded.add(chat.sessionId)
      deps.seen.add(chat.sessionId, ids)
      return
    }
    const fresh = open.filter((decision) => !deps.seen.has(chat.sessionId, decision.id))
    deps.seen.add(chat.sessionId, ids)
    if (fresh.length > 0) {
      deps.announce(chat, fresh, open)
    }
  }

  const refresh = (chat: TrackedChat<C>): Promise<void> => {
    const current = running.get(chat.sessionId)
    if (current) {
      again.set(chat.sessionId, chat)
      return current
    }
    const run = (async () => {
      let next: TrackedChat<C> | undefined = chat
      while (next) {
        again.delete(chat.sessionId)
        try {
          await readOnce(next)
        } catch (error) {
          console.warn('[overhedge-decision-alerts] read failed', error)
        }
        next = again.get(chat.sessionId)
      }
    })().finally(() => running.delete(chat.sessionId))
    running.set(chat.sessionId, run)
    return run
  }

  return {
    refresh,
    forget: (sessionId) => {
      seeded.delete(sessionId)
      deps.publish(sessionId, null)
    }
  }
}
