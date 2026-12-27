// Overhedge: how anything opens the Team panel: `openOverhedgeTeamPanel()`, or the window event
// `overhedge:open-team` (for code that must not import this module). See OVERHEDGE.md, "Team
// orchestrators".
import { useSyncExternalStore } from 'react'

export const OPEN_TEAM_EVENT = 'overhedge:open-team'

/** Opens on this server and row when given (a notification's click). */
export type TeamPanelRequest = { serverId?: string; routeId?: string; nonce: number }

let current: TeamPanelRequest | null = null
let nonce = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function openOverhedgeTeamPanel(target: { serverId?: string; routeId?: string } = {}): void {
  nonce += 1
  current = { ...target, nonce }
  emit()
}

export function closeOverhedgeTeamPanel(): void {
  current = null
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOverhedgeTeamPanelRequest(): TeamPanelRequest | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  )
}
