// Overhedge: `overhedge.team.*` on this computer's Orca: the team server entries and the relay of
// the Team panel's three calls to each team server over its encrypted team access connection.
// Only this computer's own window and CLI may call them. See OVERHEDGE.md, "Team orchestrators".
import { defineMethod, type RpcContext } from '../runtime/rpc/core'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { RemoteRuntimeRequestConnection } from '../../shared/remote-runtime/requests/remote-runtime-request-connection'
import { TEAM_ACCESS_METHODS } from '../../shared/overhedge-team/team-contract'
import {
  OVERHEDGE_TEAM_METHODS as M,
  OverhedgeTeamAddServerParams,
  OverhedgeTeamRemoveServerParams,
  OverhedgeTeamSendParams,
  OverhedgeTeamServersParams,
  OverhedgeTeamStatusParams,
  OverhedgeTeamThreadParams,
  type OverhedgeTeamCall
} from '../../shared/rpc-contract/overhedge-team-params'
import { publicTeamServer, TeamServersStore, type TeamServerEntry } from './team-servers-store'

const CALL_TIMEOUT_MS = 20_000

let store: TeamServersStore | null = null
const connections = new Map<string, RemoteRuntimeRequestConnection>()

function servers(): TeamServersStore {
  store ??= TeamServersStore.inUserData(getAppEnvironment().getPath('userData'))
  return store
}

function connectionOf(entry: TeamServerEntry): RemoteRuntimeRequestConnection {
  const known = connections.get(entry.id)
  if (known) {
    return known
  }
  const connection = new RemoteRuntimeRequestConnection({
    endpoint: entry.endpoint,
    hostPublicKeyB64: entry.hostPublicKeyB64,
    credential: { kind: 'token', deviceToken: entry.key }
  })
  connections.set(entry.id, connection)
  return connection
}

function dropConnection(id: string): void {
  connections.get(id)?.close()
  connections.delete(id)
}

/** This computer's own window or CLI; a paired device, teammate, phone or agent session is refused. */
function ownerOnly(ctx: Pick<RpcContext, 'callerScope' | 'orchestrationCaller'>): boolean {
  return (
    (!ctx.callerScope || ctx.callerScope.kind === 'owner') && ctx.orchestrationCaller === undefined
  )
}

const REFUSED = {
  ok: false as const,
  code: 'caller_refused',
  message: "Only this computer's own Orca may use its team servers."
}

async function relay<T>(
  id: string,
  method: string,
  params: unknown
): Promise<OverhedgeTeamCall<T>> {
  const entry = await servers().get(id)
  if (!entry) {
    return { ok: false, code: 'not_found', message: 'No such team server here.' }
  }
  try {
    const response = await connectionOf(entry).request<T>(method, params, CALL_TIMEOUT_MS)
    return response.ok
      ? { ok: true, result: response.result }
      : { ok: false, code: response.error.code, message: response.error.message }
  } catch (error) {
    dropConnection(id)
    const code =
      error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'unreachable'
    return { ok: false, code, message: 'The team server could not be reached.' }
  }
}

const base = {
  permission: 'workspace',
  callers: { phone: 'refused', teammate: 'refused' },
  share: 'not-shared'
} as const

export const OVERHEDGE_TEAM_CLIENT_METHODS = [
  defineMethod({
    name: M.servers,
    ...base,
    params: OverhedgeTeamServersParams,
    handler: async (_params, ctx) =>
      ownerOnly(ctx)
        ? { ok: true as const, servers: (await servers().list()).map(publicTeamServer) }
        : REFUSED
  }),
  defineMethod({
    name: M.addServer,
    ...base,
    params: OverhedgeTeamAddServerParams,
    handler: async (params, ctx) => {
      if (!ownerOnly(ctx)) {
        return REFUSED
      }
      try {
        const entry = await servers().add(params.accessText, Date.now())
        return { ok: true as const, server: publicTeamServer(entry) }
      } catch (error) {
        return {
          ok: false as const,
          code: 'invalid_access_file',
          message: error instanceof Error ? error.message : 'Not a team access file.'
        }
      }
    }
  }),
  defineMethod({
    name: M.removeServer,
    ...base,
    params: OverhedgeTeamRemoveServerParams,
    handler: async (params, ctx) => {
      if (!ownerOnly(ctx)) {
        return REFUSED
      }
      dropConnection(params.id)
      return { ok: true as const, removed: await servers().remove(params.id) }
    }
  }),
  defineMethod({
    name: M.status,
    ...base,
    params: OverhedgeTeamStatusParams,
    handler: (params, ctx) =>
      ownerOnly(ctx) ? relay(params.id, TEAM_ACCESS_METHODS.status, {}) : REFUSED
  }),
  defineMethod({
    name: M.thread,
    ...base,
    params: OverhedgeTeamThreadParams,
    handler: (params, ctx) =>
      ownerOnly(ctx)
        ? relay(params.id, TEAM_ACCESS_METHODS.thread, { routeId: params.routeId })
        : REFUSED
  }),
  defineMethod({
    name: M.send,
    ...base,
    params: OverhedgeTeamSendParams,
    handler: (params, ctx) =>
      ownerOnly(ctx)
        ? relay(params.id, TEAM_ACCESS_METHODS.send, {
            routeId: params.routeId,
            text: params.text,
            clientMessageId: params.clientMessageId
          })
        : REFUSED
  })
]
