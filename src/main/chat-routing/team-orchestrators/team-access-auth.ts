// Overhedge: a team access key signs a connection in as that team member and nothing more. The
// E2EE token auth asks this when the key is no paired device's token; the socket is then handled
// only by team-access-dispatch.ts, never by the RPC dispatcher. See OVERHEDGE.md, "Team
// orchestrators".
import { principalKeyHash } from '../../../shared/chat-routing/external-inbox-key'
import { TEAM_SOURCE, teamPersonOf } from '../../../shared/overhedge-team/team-contract'
import type { E2EEAuthenticatedDevice } from '../../runtime/rpc/server/mobile-e2ee-authenticated-device'
import { fingerprintAuthenticatedPairingCredential } from '../../runtime/rpc/server/pairing/device-principal'
import { getExternalInboxService } from '../external-inbox/external-inbox-install'
import type { ExternalInboxDb } from '../external-inbox/external-inbox-db'

export type TeamAccessGrant = { principal: string; person: string }

const KEY_SHAPE = /^oxk_[A-Za-z0-9_-]{20,}$/

/** The team principal this key belongs to, or null (no inbox, not a team key, unknown key). */
export function teamPrincipalOfKey(
  db: ExternalInboxDb | null,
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

function inboxDb(): ExternalInboxDb | null {
  try {
    return getExternalInboxService({ create: false })?.db ?? null
  } catch {
    return null
  }
}

/** The authenticated device of a team key; it carries no pairing, no grants and no account. */
export function resolveTeamAccessDevice(
  token: string,
  db: ExternalInboxDb | null = inboxDb()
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
  db: ExternalInboxDb | null = inboxDb()
): boolean {
  const grant = device.deviceToken ? teamPrincipalOfKey(db, device.deviceToken) : null
  return grant !== null && grant.principal === device.overhedgeTeam?.principal
}
