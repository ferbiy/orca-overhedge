// Overhedge: the Team panel's calls to this computer's Orca (`overhedge.team.*`), which keeps the
// team server entries and relays to each team server. See OVERHEDGE.md, "Team orchestrators".
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type {
  TeamSendResult,
  TeamStatus,
  TeamThread
} from '../../../../../shared/overhedge-team/team-contract'
import {
  OVERHEDGE_TEAM_METHODS as M,
  type OverhedgeTeamCall,
  type OverhedgeTeamServer
} from '../../../../../shared/rpc-contract/overhedge-team-params'
import type { RpcMethodName } from '../../../../../shared/rpc-contract/rpc-params-catalog.generated'

const LOCAL = { kind: 'local' } as const

type Refusal = { ok: false; code: string; message: string }

async function local<T>(method: RpcMethodName, params: unknown): Promise<T | Refusal> {
  try {
    return await callRuntimeRpc<T | Refusal>(LOCAL, method, params, { timeoutMs: 30_000 })
  } catch (error) {
    return {
      ok: false,
      code: 'unavailable',
      message: error instanceof Error ? error.message : 'This Orca cannot reach its team servers.'
    }
  }
}

export async function listTeamServers(): Promise<OverhedgeTeamServer[]> {
  const answer = await local<{ ok: true; servers: OverhedgeTeamServer[] }>(M.servers, {})
  return answer.ok ? answer.servers : []
}

export async function addTeamServer(
  accessText: string
): Promise<{ ok: true; server: OverhedgeTeamServer } | Refusal> {
  return local(M.addServer, { accessText })
}

export async function removeTeamServer(id: string): Promise<void> {
  await local(M.removeServer, { id })
}

export function readTeamStatus(id: string): Promise<OverhedgeTeamCall<TeamStatus>> {
  return local<OverhedgeTeamCall<TeamStatus>>(M.status, { id })
}

export function readTeamThread(
  id: string,
  routeId: string
): Promise<OverhedgeTeamCall<TeamThread>> {
  return local<OverhedgeTeamCall<TeamThread>>(M.thread, { id, routeId })
}

export function sendTeamMessage(
  id: string,
  routeId: string,
  text: string,
  clientMessageId: string
): Promise<OverhedgeTeamCall<TeamSendResult>> {
  return local<OverhedgeTeamCall<TeamSendResult>>(M.send, { id, routeId, text, clientMessageId })
}
