// Overhedge: everything a team access connection can do. The WebSocket dispatch hands every request
// of a team socket here and nowhere else, so a team key never reaches the RPC dispatcher: three
// methods (status, thread, send), each scoped to the key's own routes; anything else is refused.
// See OVERHEDGE.md, "Team orchestrators".
import { errorResponse, successResponse } from '../../runtime/rpc/responses/rpc-response'
import {
  TEAM_ACCESS_METHODS,
  TeamSendParams,
  TeamStatusParams,
  TeamThreadParams
} from '#shared/overhedge-team/team-contract'
import { getExternalInboxService } from '../external-inbox/external-inbox-install'
import type { ExternalInboxService } from '../external-inbox/external-inbox-service'
import {
  registerTeamAccessInbox,
  teamAccessStillValid,
  type TeamAccessGrant
} from './team-access-auth'
import { buildTeamStatus, type TeamStatusPorts } from './team-status'
import {
  readTeamThread,
  sendTeamMessage,
  TeamSendLimiter,
  type TeamReplyPort
} from './team-messages'
import { teamHostPorts } from './team-host-port'

registerTeamAccessInbox(() => getExternalInboxService({ create: false })?.db ?? null)

type TeamRequest = { id: string; method: string; params?: unknown }
type TeamDevice = { deviceToken?: string; overhedgeTeam?: TeamAccessGrant }
type TeamRuntime = {
  parts: { host: { getRuntimeId(): string }; orchestration: { getOrchestrationDb(): unknown } }
}

export type TeamAccessAnswer =
  | { ok: true; result: unknown }
  | { ok: false; code: string; message: string }

const limiter = new TeamSendLimiter()

const refused = (code: string, message: string): TeamAccessAnswer => ({ ok: false, code, message })

/** The answer to one team request; pure over its inputs, so the auth boundary is testable. */
export async function answerTeamAccess(input: {
  request: TeamRequest
  device: TeamDevice
  service: Pick<ExternalInboxService, 'db' | 'enqueue'> | null
  ports: TeamStatusPorts & TeamReplyPort
  limiter: TeamSendLimiter
  now: number
}): Promise<TeamAccessAnswer> {
  const { request, device, service } = input
  const grant = device.overhedgeTeam
  if (!grant || !device.deviceToken || !service) {
    return refused('unauthorized', 'Team access is not available.')
  }
  if (!teamAccessStillValid(device, service.db)) {
    return refused('unauthorized', 'This team access key is no longer valid.')
  }
  switch (request.method) {
    case TEAM_ACCESS_METHODS.status: {
      if (!TeamStatusParams.safeParse(request.params ?? {}).success) {
        return refused('invalid_argument', 'Bad parameters.')
      }
      return {
        ok: true,
        result: await buildTeamStatus({ db: service.db, grant, ports: input.ports, now: input.now })
      }
    }
    case TEAM_ACCESS_METHODS.thread: {
      const params = TeamThreadParams.safeParse(request.params)
      if (!params.success) {
        return refused('invalid_argument', 'Bad parameters.')
      }
      const thread = await readTeamThread({
        db: service.db,
        grant,
        routeId: params.data.routeId,
        replies: input.ports
      })
      return thread ? { ok: true, result: thread } : refused('not_found', 'No such orchestrator.')
    }
    case TEAM_ACCESS_METHODS.send: {
      const params = TeamSendParams.safeParse(request.params)
      if (!params.success) {
        return refused('invalid_argument', 'Bad parameters.')
      }
      const key = device.deviceToken
      return {
        ok: true,
        result: sendTeamMessage({
          db: service.db,
          enqueue: (enqueueRequest) => service.enqueue({ request: enqueueRequest, key }),
          grant,
          limiter: input.limiter,
          routeId: params.data.routeId,
          text: params.data.text,
          clientMessageId: params.data.clientMessageId,
          now: input.now
        })
      }
    }
    default:
      return refused(
        'forbidden',
        'Team access can read orchestrator status and send messages only.'
      )
  }
}

export async function answerTeamAccessRequest(
  request: TeamRequest,
  device: TeamDevice,
  runtime: TeamRuntime
): Promise<string> {
  const meta = { runtimeId: runtime.parts.host.getRuntimeId() }
  let answer: TeamAccessAnswer
  try {
    answer = await answerTeamAccess({
      request,
      device,
      service: getExternalInboxService({ create: false }),
      ports: teamHostPorts(runtime),
      limiter,
      now: Date.now()
    })
  } catch {
    answer = refused('internal_error', 'The team status could not be read.')
  }
  return JSON.stringify(
    answer.ok
      ? successResponse(request.id, meta, answer.result)
      : errorResponse(request.id, meta, answer.code, answer.message)
  )
}
