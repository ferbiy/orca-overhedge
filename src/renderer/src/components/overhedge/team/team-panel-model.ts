// Overhedge: the Team panel's rows from a team server's status record: what each row says, and
// which rows are dimmed because their orchestrator has been quiet a long time (it may need cover).
// See OVERHEDGE.md, "Team orchestrators".
import type {
  TeamMessageForYou,
  TeamOrchestratorStatus,
  TeamStatus
} from '../../../../../shared/overhedge-team/team-contract'

/** Quiet longer than this and the row is dimmed. */
export const TEAM_DIM_AFTER_MS = 24 * 60 * 60 * 1000

export type TeamRowActivity = 'running' | 'recent' | 'quiet' | 'unknown' | 'unavailable'

export type TeamRow = {
  routeId: string
  chat: string
  project: string | null
  owner: string | null
  ownedByYou: boolean
  activity: TeamRowActivity
  dimmed: boolean
  lastActivityAt: number | null
  /** The current work line, or null when the orchestrator published none. */
  statusLine: string | null
  statusSource: 'orchestration' | 'summary' | null
  decisionCount: number
  status: TeamOrchestratorStatus
}

function activityOf(status: TeamOrchestratorStatus, now: number): TeamRowActivity {
  if (status.state === 'unavailable') {
    return 'unavailable'
  }
  if (status.turnRunning) {
    return 'running'
  }
  if (status.lastActivityAt === null) {
    return 'unknown'
  }
  return now - status.lastActivityAt > TEAM_DIM_AFTER_MS ? 'quiet' : 'recent'
}

export function teamRows(status: TeamStatus, now: number): TeamRow[] {
  const rows = status.orchestrators.map((orchestrator) => {
    const activity = activityOf(orchestrator, now)
    return {
      routeId: orchestrator.routeId,
      chat: orchestrator.chat,
      project: orchestrator.project,
      owner: orchestrator.owner,
      ownedByYou: orchestrator.owner === status.you,
      activity,
      dimmed: activity === 'quiet' || activity === 'unknown' || activity === 'unavailable',
      lastActivityAt: orchestrator.lastActivityAt,
      statusLine: orchestrator.work?.text ?? null,
      statusSource: orchestrator.work?.source ?? null,
      decisionCount: orchestrator.openDecisions.length,
      status: orchestrator
    }
  })
  // Active first, then by project and chat name; dimmed rows sink.
  return rows.sort((a, b) => {
    if (a.dimmed !== b.dimmed) {
      return a.dimmed ? 1 : -1
    }
    const project = (a.project ?? '').localeCompare(b.project ?? '')
    return project !== 0 ? project : a.chat.localeCompare(b.chat)
  })
}

export type TeamAge = { unit: 'now' } | { unit: 'minutes' | 'hours' | 'days'; count: number }

export function teamAge(at: number, now: number): TeamAge {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000)
  if (minutes < 1) {
    return { unit: 'now' }
  }
  if (minutes < 60) {
    return { unit: 'minutes', count: minutes }
  }
  const hours = Math.floor(minutes / 60)
  return hours < 48
    ? { unit: 'hours', count: hours }
    : { unit: 'days', count: Math.floor(hours / 24) }
}

/** Teammate messages to your own orchestrators that this window has not announced yet. */
export function freshForYou(
  items: readonly TeamMessageForYou[],
  seen: ReadonlySet<string>
): TeamMessageForYou[] {
  return items.filter((item) => !seen.has(item.id)).sort((a, b) => a.at - b.at)
}
