// Overhedge: who owns each routed orchestrator and its project, as the host user set them
// (`orca chat team-orchestrator set`). Kept in the external inbox file. See OVERHEDGE.md,
// "Team orchestrators".
import type { ExternalInboxDb } from '../external-inbox/external-inbox-db'

export type TeamChatRow = {
  orca_session_id: string
  chat_label: string
  owner: string
  project: string | null
}

export function setTeamChat(db: ExternalInboxDb, row: TeamChatRow, now: number): void {
  db.prepare(
    `INSERT INTO team_chats (orca_session_id, chat_label, owner, project, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (orca_session_id) DO UPDATE SET chat_label = excluded.chat_label,
       owner = excluded.owner, project = excluded.project, updated_at = excluded.updated_at`
  ).run(row.orca_session_id, row.chat_label, row.owner, row.project, now)
}

export function removeTeamChat(db: ExternalInboxDb, orcaSessionId: string): boolean {
  return (
    db.prepare('DELETE FROM team_chats WHERE orca_session_id = ?').run(orcaSessionId).changes > 0
  )
}

export function readTeamChats(db: ExternalInboxDb): Map<string, TeamChatRow> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
  const rows = db
    .prepare('SELECT orca_session_id, chat_label, owner, project FROM team_chats')
    .all() as TeamChatRow[]
  return new Map(rows.map((row) => [row.orca_session_id, row]))
}
