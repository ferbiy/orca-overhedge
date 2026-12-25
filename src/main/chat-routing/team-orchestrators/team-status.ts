// Overhedge: the read-only status record a team key reads: one row per orchestrator routed to that
// person, built only from whitelisted facts (team-chat-facts.ts, the orchestration run, the route),
// and the teammates' messages to that person's own orchestrators. See OVERHEDGE.md, "Team
// orchestrators".
import {
  isExcludedTeamChat,
  TEAM_LIMITS,
  TEAM_SOURCE,
  teamPersonOf,
  type TeamMessageForYou,
  type TeamOrchestratorStatus,
  type TeamStatus,
  type TeamWork
} from '../../../shared/overhedge-team/team-contract'
import { teamSafeLine } from '../../../shared/overhedge-team/team-chat-facts'
import type { ExternalInboxDb } from '../external-inbox/external-inbox-db'
import type { RouteRow } from '../external-inbox/external-inbox-routes'
import { readTeamChats } from './team-chats-store'
import type { TeamAccessGrant } from './team-access-auth'

export type TeamChatFacts = {
  lastActivityAt: number | null
  turnRunning: boolean
  openDecisions: string[]
  summaryLine: string | null
  scheduled: string[]
}

export type TeamRunWork = { objective: string; done: number; total: number; running: number }

export type TeamStatusPorts = {
  /** Facts of the chat's running session; null when the host cannot read it now. */
  chatFacts(sessionId: string): Promise<TeamChatFacts | null>
  /** The newest orchestration run this chat coordinates, if any. */
  runWork(orcaSessionId: string): TeamRunWork | null
}

/** The routes a team member may see: theirs, not removed, never maestro. */
export function teamRoutesOf(db: ExternalInboxDb, principal: string): RouteRow[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const rows = db
    .prepare("SELECT * FROM routes WHERE principal = ? AND state != 'removed' ORDER BY chat_label")
    .all(principal) as RouteRow[]
  return rows.filter((route) => !isExcludedTeamChat(route.chat_label))
}

function workOf(run: TeamRunWork | null, summary: string | null): TeamWork | null {
  if (run) {
    const parts = [`${run.done}/${run.total} tasks done`]
    if (run.running > 0) {
      parts.push(`${run.running} running`)
    }
    return {
      source: 'orchestration',
      text: teamSafeLine(`${run.objective} (${parts.join(', ')})`)
    }
  }
  return summary ? { source: 'summary', text: summary } : null
}

function forYou(
  db: ExternalInboxDb,
  grant: TeamAccessGrant,
  owned: ReadonlySet<string>,
  now: number
): TeamMessageForYou[] {
  if (owned.size === 0) {
    return []
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const rows = db
    .prepare(
      `SELECT r.record_id, r.route_id, r.principal, r.text, r.accepted_at, ro.chat_label,
         ro.orca_session_id
       FROM records r JOIN routes ro ON ro.route_id = r.route_id
       JOIN principals p ON p.principal = r.principal
       WHERE p.source = ? AND r.principal != ? AND r.accepted_at >= ?
       ORDER BY r.accepted_at DESC LIMIT 200`
    )
    .all(TEAM_SOURCE, grant.principal, now - TEAM_LIMITS.forYouWindowMs) as {
    record_id: string
    route_id: string
    principal: string
    text: string | null
    accepted_at: number
    chat_label: string
    orca_session_id: string
  }[]
  return rows
    .filter((row) => owned.has(row.orca_session_id) && !isExcludedTeamChat(row.chat_label))
    .slice(0, TEAM_LIMITS.maxForYou)
    .map((row) => ({
      id: row.record_id,
      routeId: row.route_id,
      chat: row.chat_label,
      from: teamPersonOf(row.principal) ?? row.principal,
      at: row.accepted_at,
      preview: teamSafeLine(row.text ?? '', 160)
    }))
}

export async function buildTeamStatus(input: {
  db: ExternalInboxDb
  grant: TeamAccessGrant
  ports: TeamStatusPorts
  now: number
}): Promise<TeamStatus> {
  const { db, grant, ports, now } = input
  const team = readTeamChats(db)
  const orchestrators: TeamOrchestratorStatus[] = []
  for (const route of teamRoutesOf(db, grant.principal)) {
    const meta = team.get(route.orca_session_id)
    const active = route.state === 'active'
    const facts = active ? await ports.chatFacts(route.session_id).catch(() => null) : null
    orchestrators.push({
      routeId: route.route_id,
      chat: teamSafeLine(meta?.chat_label ?? route.chat_label, 80),
      project: meta?.project ?? route.workspace ?? null,
      owner: meta?.owner ?? null,
      state: active ? 'active' : 'unavailable',
      lastActivityAt: facts?.lastActivityAt ?? null,
      turnRunning: facts?.turnRunning ?? false,
      work: workOf(ports.runWork(route.orca_session_id), facts?.summaryLine ?? null),
      openDecisions: facts?.openDecisions ?? [],
      scheduled: facts?.scheduled ?? []
    })
  }
  const owned = new Set(
    [...team.values()].filter((row) => row.owner === grant.person).map((row) => row.orca_session_id)
  )
  return {
    you: grant.person,
    generatedAt: now,
    orchestrators,
    forYou: forYou(db, grant, owned, now)
  }
}
