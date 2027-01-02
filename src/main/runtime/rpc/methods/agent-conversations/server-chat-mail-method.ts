// Overhedge: `agent.serverChatMail` / `agent.setServerChatMail`, which paired servers' chats may
// message the chats on this desktop (server -> Mac chat delivery). Changing it is for a person on
// this computer only, never an agent. See OVERHEDGE.md, "Server -> Mac chat delivery".
import { defineMethod, type RpcContext } from '../../core'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { isPersonCaller } from '../orchestration/access/worker-approval-access'
import { pairedServerAsksFor } from '../../../orchestration/federation/paired-server-asks/paired-server-asks-pull'
import {
  SERVER_CHAT_MAIL_LIST_METHOD,
  SERVER_CHAT_MAIL_SET_METHOD,
  ServerChatMailListParams,
  ServerChatMailSetParams,
  type ServerChatMailList
} from '#shared/chat-routing/server-chat-mail-contract'
import {
  listClientChatGrants,
  setClientChatServerAllowed
} from '../../../../chat-routing/client-chat-grant'

const NOTHING_CHANGED = { effectsApplied: false } as const

async function pairedServers(): Promise<{ environmentId: string; name: string }[]> {
  const { createOrchestrationEnvironmentTransport } =
    await import('../../../environments/requests/orchestration-environment-transport')
  const environments = (await createOrchestrationEnvironmentTransport().list?.()) ?? []
  return environments.map((environment) => ({
    environmentId: environment.environmentId,
    name: environment.name || environment.environmentId
  }))
}

/** The server's key, which the choice is kept by: from a choice made before, else read now. */
async function serverKeyOf(ctx: RpcContext, environmentId: string): Promise<string> {
  const db = ctx.runtime.parts.orchestration.getOrchestrationDb()
  const known = listClientChatGrants(db).find((grant) => grant.environmentId === environmentId)
  if (known) {
    return known.serverKey
  }
  const asks = await pairedServerAsksFor(ctx.runtime, db, environmentId).catch(() => null)
  if (!asks) {
    throw new OrchestrationError(
      'remote_runtime_unavailable',
      "Can't reach that server now, or its Orca is too old to message chats here. Nothing was changed.",
      NOTHING_CHANGED
    )
  }
  return asks.serverKey
}

export const SERVER_CHAT_MAIL_METHODS = [
  defineMethod({
    name: SERVER_CHAT_MAIL_LIST_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ServerChatMailListParams,
    handler: async (_params, ctx): Promise<ServerChatMailList> => {
      const grants = listClientChatGrants(ctx.runtime.parts.orchestration.getOrchestrationDb())
      const allowed = new Set(
        grants.filter((grant) => grant.allowed).map((grant) => grant.environmentId)
      )
      return {
        servers: (await pairedServers()).map((server) => ({
          ...server,
          allowed: allowed.has(server.environmentId)
        })),
        canChange: isPersonCaller(ctx)
      }
    }
  }),
  defineMethod({
    name: SERVER_CHAT_MAIL_SET_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ServerChatMailSetParams,
    handler: async (params, ctx) => {
      if (!isPersonCaller(ctx)) {
        throw new OrchestrationError(
          'approval_requires_person',
          'Only a person on this computer can choose which servers may message its chats. Nothing was changed.',
          NOTHING_CHANGED
        )
      }
      const paired = await ctx.runtime.parts.orchestration
        .resolveOrchestrationWorkerServer(params.environmentId)
        .catch(() => null)
      if (!paired) {
        throw new OrchestrationError(
          'not_found',
          'That server is not paired with this computer. Nothing was changed.',
          NOTHING_CHANGED
        )
      }
      const serverKey = await serverKeyOf(ctx, params.environmentId)
      setClientChatServerAllowed(
        ctx.runtime.parts.orchestration.getOrchestrationDb(),
        { serverKey, environmentId: params.environmentId },
        params.allowed
      )
      // The pull loop starts (or pulls once more), so the server hears the change within a pull.
      ctx.runtime.parts.mail.ensureOrchestrationPeerMailRelay(params.environmentId)
      return { environmentId: params.environmentId, allowed: params.allowed }
    }
  })
]
