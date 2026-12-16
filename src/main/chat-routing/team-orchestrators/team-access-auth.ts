// Overhedge: a team access key signs a connection in as that team member and nothing more. The
// E2EE token auth asks this when the key is no paired device's token; the socket is then handled
// only by team-access-dispatch.ts, never by the RPC dispatcher. See OVERHEDGE.md, "Team
// orchestrators". Kept light on purpose: the socket auth files import it, so it must not import the
// inbox service or the runtime; team-access-dispatch.ts registers the inbox it reads.
import { principalKeyHash } from '../../../shared/chat-routing/external-inbox-key'
import {
  TEAM_SOURCE,
  teamPersonOf,
  type TeamAccessGrant
} from '../../../shared/overhedge-team/team-contract'
import type { E2EEAuthenticatedDevice } from '../../runtime/rpc/server/mobile-e2ee-authenticated-device'
import { fingerprintAuthenticatedPairingCredential } from '../../runtime/rpc/server/pairing/device-principal'

export type { TeamAccessGrant }

/** The slice of the inbox database a key check needs. */
export type TeamAccessDb = { prepare(sql: string): { get(...params: unknown[]): unknown } }

let inboxDbOf: () => TeamAccessDb | null = () => null

/** Set once by team-access-dispatch.ts, which the WebSocket dispatch loads with the server. */
export function registerTeamAccessInbox(read: () => TeamAccessDb | null): void {
  inboxDbOf = read
}

const KEY_SHAPE = /^oxk_[A-Za-z0-9_-]{20,}$/

/** The team principal this key belongs to, or null (no inbox, not a team key, unknown key). */
export function teamPrincipalOfKey(
  db: TeamAccessDb | null,
  key: string
): TeamAccessGrant | null {
  if (!db || !KEY_SHAPE.test(key)) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects one column of the inbox schema (external-inbox-db.ts).
  const row = db
    .prepare('SELECT principal FROM principals WHERE key_hash = ? AND source = ?')
    .get(principalKeyHash(key), TEAM_SOURCE) as { principal: string } | undefined
  const person = row ? teamPersonOf(row.principal) : null
  return row && person ? { principal: row.principal, person } : null
}

function inboxDb(): TeamAccessDb | null {
  try {
    return inboxDbOf()
  } catch {
    return null
  }
}

/** The authenticated device of a team key; it carries no pairing, no grants and no account. */
export function resolveTeamAccessDevice(
  token: string,
  db: TeamAccessDb | null = inboxDb()
): E2EEAuthenticatedDevice | null {
  const grant = teamPrincipalOfKey(db, token)
  if (!grant) {
    return null
  }
  const deviceId = `overhedge-team:${grant.principal}`
  return {
    deviceId,
    // A desktop-like client, but every request is answered by the team handler alone.
    scope: 'runtime',
    clientId: deviceId,
    callerFingerprint: fingerprintAuthenticatedPairingCredential(`overhedge-team:${token}`),
    credentialRevision: 0,
    deviceToken: token,
    overhedgeTeam: grant
  }
}

/** Rechecked on every message: a rotated key or a removed principal closes the socket at once. */
export function teamAccessStillValid(
  device: Pick<E2EEAuthenticatedDevice, 'deviceToken' | 'overhedgeTeam'>,
  db: TeamAccessDb | null = inboxDb()
): boolean {
  const grant = device.deviceToken ? teamPrincipalOfKey(db, device.deviceToken) : null
  return grant !== null && grant.principal === device.overhedgeTeam?.principal
}
