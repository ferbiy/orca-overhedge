// Overhedge: the host user's team setup on the shared server: an orchestrator's owner and project
// (`orca chat team-orchestrator set|remove`) and the server key a team access file carries
// (`orca chat team-access add`). Same callers as every `externalInbox.*` method: this host's owner
// outside agent sessions. See OVERHEDGE.md, "Team orchestrators".
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { E2EE_KEYPAIR_FILENAME } from '../../../shared/remote-runtime/host-store/runtime-e2ee-keypair-file'
import { isExcludedTeamChat, TEAM_SOURCE } from '../../../shared/overhedge-team/team-contract'
import type { ExternalInboxDb } from '../external-inbox/external-inbox-db'
import { readPrincipal } from '../external-inbox/external-inbox-routes'
import { removeTeamChat, setTeamChat } from './team-chats-store'

export type TeamOwnerRefusal = { ok: false; code: string; message: string }

/** A team principal's route never reaches maestro (route add and rebind ask this). */
export function teamRouteRefusal(
  db: ExternalInboxDb,
  principal: string,
  chatLabel: string
): TeamOwnerRefusal | null {
  return readPrincipal(db, principal)?.source === TEAM_SOURCE && isExcludedTeamChat(chatLabel)
    ? {
        ok: false,
        code: 'team_maestro_excluded',
        message: 'maestro is excluded from team access. No route was changed.'
      }
    : null
}

export function setTeamOrchestrator(
  db: ExternalInboxDb,
  input: { orcaSessionId: string; chatLabel: string; owner: string; project: string | null },
  now: number
): { ok: true } | TeamOwnerRefusal {
  if (isExcludedTeamChat(input.chatLabel)) {
    return {
      ok: false,
      code: 'team_maestro_excluded',
      message: 'maestro is excluded from team access.'
    }
  }
  setTeamChat(
    db,
    {
      orca_session_id: input.orcaSessionId,
      chat_label: input.chatLabel,
      owner: input.owner,
      project: input.project
    },
    now
  )
  return { ok: true }
}

export function removeTeamOrchestrator(db: ExternalInboxDb, orcaSessionId: string): boolean {
  return removeTeamChat(db, orcaSessionId)
}

/** This server's E2EE public key, read from its keypair file; never created here. */
export async function readTeamHostKey(
  userData: string = getAppEnvironment().getPath('userData')
): Promise<string | null> {
  try {
    const parsed: unknown = JSON.parse(
      await readFile(join(userData, E2EE_KEYPAIR_FILENAME), 'utf8')
    )
    if (parsed && typeof parsed === 'object' && 'publicKeyB64' in parsed) {
      const key = parsed.publicKeyB64
      return typeof key === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(key) ? key : null
    }
    return null
  } catch {
    return null
  }
}
