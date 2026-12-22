// Overhedge: the WebSocket dispatch with the team access branch in front of it. A team socket's
// requests go to team-access-dispatch.ts and never reach upstream's dispatch; every other socket is
// handled exactly as upstream handles it. RuntimeRpcLifecycle extends this class instead of
// RuntimeRpcWebSocketDispatch (one line). See OVERHEDGE.md, "Team orchestrators".
import type { WebSocket } from 'ws'
import type { AuthenticatedMobileSocket } from '../../runtime/rpc/mobile/mobile-socket-wiring'
import type { RpcBinarySender } from '../../runtime/rpc/transports/rpc-binary-sender'
import type { WebSocketTransport } from '../../runtime/rpc/transports/websocket/ws-transport'
import { RuntimeRpcWebSocketDispatch } from '../../runtime/rpc/server/runtime-rpc-websocket-dispatch'
import { answerTeamAccessRequest } from './team-access-dispatch'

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

export class OverhedgeTeamWebSocketDispatch extends RuntimeRpcWebSocketDispatch {
  protected override async handleWebSocketMessage(
    rawMessage: string,
    reply: (response: string, method?: string) => void,
    sendBinary: RpcBinarySender,
    wsTransport?: WebSocketTransport,
    ws?: WebSocket,
    authenticatedDeviceToken?: string | null,
    authenticatedSocket?: AuthenticatedMobileSocket
  ): Promise<void> {
    const device = authenticatedSocket?.device
    if (!device?.overhedgeTeam) {
      return super.handleWebSocketMessage(
        rawMessage,
        reply,
        sendBinary,
        wsTransport,
        ws,
        authenticatedDeviceToken,
        authenticatedSocket
      )
    }
    const request = teamRequestOf(rawMessage)
    reply(
      request
        ? await answerTeamAccessRequest(request, device, this.runtime)
        : JSON.stringify(this.buildError('unknown', 'bad_request', 'Invalid request'))
    )
  }
}
