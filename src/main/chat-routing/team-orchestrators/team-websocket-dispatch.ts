// Overhedge: the WebSocket requests with the team access branch in front of them. A team socket's
// requests go to team-access-dispatch.ts and never reach upstream's handling; every other socket is
// handled exactly as upstream handles it. runtime-rpc-parts.ts builds this class instead of
// WebSocketRequests. See OVERHEDGE.md, "Team orchestrators".
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { WebSocketRequests } from '../../runtime/rpc/server/websocket-requests'
import { answerTeamAccessRequest } from './team-access-dispatch'

type TeamWebSocketHost = ConstructorParameters<typeof WebSocketRequests>[0] & {
  runtime: OrcaRuntimeService
}

function teamRequestOf(
  rawMessage: string
): { id: string; method: string; params?: unknown } | null {
  try {
    const parsed: unknown = JSON.parse(rawMessage)
    if (typeof parsed !== 'object' || parsed === null) {
      return null
    }
    const { id, method, params } = Object.fromEntries(Object.entries(parsed))
    return typeof id === 'string' && id && typeof method === 'string' && method
      ? { id, method, params }
      : null
  } catch {
    return null
  }
}

export class OverhedgeTeamWebSocketRequests extends WebSocketRequests {
  constructor(private readonly teamHost: TeamWebSocketHost) {
    super(teamHost)
  }

  override async handle(...args: Parameters<WebSocketRequests['handle']>): Promise<void> {
    const [rawMessage, reply, , , , , authenticatedSocket] = args
    const device = authenticatedSocket?.device
    if (!device?.overhedgeTeam) {
      return super.handle(...args)
    }
    const request = teamRequestOf(rawMessage)
    reply(
      request
        ? await answerTeamAccessRequest(request, device, this.teamHost.runtime)
        : JSON.stringify(this.teamHost.buildError('unknown', 'bad_request', 'Invalid request'))
    )
  }
}
