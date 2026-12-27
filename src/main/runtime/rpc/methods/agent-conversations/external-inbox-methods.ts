// Overhedge: `externalInbox.*`, durable external messages (Slack mentions a kit helper received)
// queued into one owner-approved chat. Only this host's owner, outside any agent's session, may
// call them; enqueue and status also need the principal's key. See OVERHEDGE.md, "External inbox"
// and decisions/external-inbox/api.md.
import { defineMethod, type RpcContext } from '../../core'
import {
  EXTERNAL_INBOX_METHODS as M,
  externalInboxRequestSchema,
  type ExternalInboxEnqueueResult
} from '../../../../../shared/chat-routing/external-inbox-contract'
import {
  ExternalInboxCapabilitiesParams,
  ExternalInboxEnqueueParams,
  ExternalInboxPrincipalAddParams,
  ExternalInboxPrincipalRotateParams,
  ExternalInboxRouteAddParams,
  ExternalInboxRouteListParams,
  ExternalInboxRouteRebindParams,
  ExternalInboxRouteRemoveParams,
  ExternalInboxStatusParams,
  ExternalInboxTeamChatRemoveParams,
  ExternalInboxTeamChatSetParams,
  ExternalInboxTeamHostKeyParams
} from '../../../../../shared/rpc-contract/external-inbox-params'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { localHostLabel } from '../../../../chat-routing/chat-directory'
import { EXTERNAL_INBOX_CAPABILITIES } from '../../../../chat-routing/external-inbox/external-inbox-service'
import { getExternalInboxService } from '../../../../chat-routing/external-inbox/external-inbox-install'
import { refusal } from '../../../../chat-routing/external-inbox/external-inbox-intake-plan'
import { ExternalInboxRouteError } from '../../../../chat-routing/external-inbox/external-inbox-routes'
import { resolveRouteChat } from '../../../../chat-routing/external-inbox/external-inbox-route-resolve'
import { readLocalOpenChats } from './open-chat-list-method'
import {
  readTeamHostKey,
  removeTeamOrchestrator,
  setTeamOrchestrator,
  teamRouteRefusal
} from '../../../../chat-routing/team-orchestrators/team-owner-methods'

type Failure = { ok: false; code: string; message: string; candidates?: unknown }

/** This host's owner (its desktop or its own CLI), never a paired device, a teammate, a phone or
 *  an agent's session. Same-user processes are not told apart: see the limits in OVERHEDGE.md. */
export function externalInboxCallerRefusal(
  ctx: Pick<RpcContext, 'callerScope' | 'caller' | 'orchestrationCaller'>
): Failure | null {
  if (ctx.callerScope && ctx.callerScope.kind !== 'owner') {
    return {
      ok: false,
      code: 'caller_refused',
      message: 'Only this host itself may use the external inbox.'
    }
  }
  if (ctx.caller?.kind === 'paired-device' || ctx.orchestrationCaller !== undefined) {
    return {
      ok: false,
      code: 'caller_refused',
      message:
        'The external inbox refuses calls from paired devices and from agent sessions; run it as the host user outside Orca chats.'
    }
  }
  return null
}

function admin<T>(ctx: RpcContext, work: () => T | Promise<T>): Promise<T | Failure> {
  const refused = externalInboxCallerRefusal(ctx)
  if (refused) {
    return Promise.resolve(refused)
  }
  return (async () => {
    try {
      return await work()
    } catch (error) {
      if (error instanceof ExternalInboxRouteError) {
        return { ok: false as const, code: error.code, message: error.message }
      }
      throw error
    }
  })()
}

function service() {
  return getExternalInboxService({ create: true })!
}

async function resolveChat(ctx: RpcContext, written: string) {
  if (!getStructuredAgentSessionHost()) {
    await ctx.runtime.ensureStructuredAgentSessionHost().catch(() => undefined)
  }
  return resolveRouteChat({
    written,
    rows: await readLocalOpenChats(ctx.runtime),
    host: getStructuredAgentSessionHost(),
    hostLabel: localHostLabel()
  })
}

const base = {
  permission: 'workspace',
  callers: { phone: 'refused', teammate: 'refused' },
  share: 'not-shared'
} as const

export const EXTERNAL_INBOX_RPC_METHODS = [
  defineMethod({
    name: M.capabilities,
    ...base,
    params: ExternalInboxCapabilitiesParams,
    handler: () => EXTERNAL_INBOX_CAPABILITIES
  }),
  defineMethod({
    name: M.principalAdd,
    ...base,
    params: ExternalInboxPrincipalAddParams,
    handler: (params, ctx) =>
      admin(ctx, () => {
        service().addPrincipal({
          principal: params.principal,
          source: params.source,
          keyHash: params.key_hash
        })
        return { ok: true as const, principal: params.principal, source: params.source }
      })
  }),
  defineMethod({
    name: M.principalRotate,
    ...base,
    params: ExternalInboxPrincipalRotateParams,
    handler: (params, ctx) =>
      admin(ctx, () => {
        service().rotatePrincipal({ principal: params.principal, keyHash: params.key_hash })
        return { ok: true as const, principal: params.principal }
      })
  }),
  defineMethod({
    name: M.routeAdd,
    ...base,
    params: ExternalInboxRouteAddParams,
    handler: (params, ctx) =>
      admin(ctx, async () => {
        const resolved = await resolveChat(ctx, params.chat)
        if (!resolved.ok) {
          return resolved
        }
        const team = teamRouteRefusal(service().db, params.principal, resolved.binding.chatLabel)
        if (team) {
          return team
        }
        const route = service().addRoute({
          routeId: params.route_id,
          principal: params.principal,
          binding: resolved.binding
        })
        return { ok: true as const, route }
      })
  }),
  defineMethod({
    name: M.routeRebind,
    ...base,
    params: ExternalInboxRouteRebindParams,
    handler: (params, ctx) =>
      admin(ctx, async () => {
        const resolved = await resolveChat(ctx, params.chat)
        if (!resolved.ok) {
          return resolved
        }
        const principal = service()
          .listRoutes()
          .find((route) => route.route_id === params.route_id)
        const team = principal
          ? teamRouteRefusal(service().db, principal.principal, resolved.binding.chatLabel)
          : null
        if (team) {
          return team
        }
        const rebound = service().rebindRoute({
          routeId: params.route_id,
          binding: resolved.binding,
          carry: params.carry === true
        })
        return { ok: true as const, ...rebound }
      })
  }),
  defineMethod({
    name: M.routeRemove,
    ...base,
    params: ExternalInboxRouteRemoveParams,
    handler: (params, ctx) =>
      admin(ctx, () => ({ ok: true as const, route: service().removeRoute(params.route_id) }))
  }),
  defineMethod({
    name: M.routeList,
    ...base,
    params: ExternalInboxRouteListParams,
    handler: (_params, ctx) =>
      admin(ctx, () => ({
        ok: true as const,
        routes: getExternalInboxService({ create: false })?.listRoutes() ?? []
      }))
  }),
  defineMethod({
    name: M.enqueue,
    ...base,
    params: ExternalInboxEnqueueParams,
    handler: (params, ctx): ExternalInboxEnqueueResult => {
      const refused = externalInboxCallerRefusal(ctx)
      if (refused) {
        return refusal('caller_refused', refused.message)
      }
      const parsed = externalInboxRequestSchema.safeParse(params.request)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        const index =
          issue?.path[0] === 'records' && typeof issue.path[1] === 'number'
            ? issue.path[1]
            : undefined
        return refusal(
          'invalid_request',
          `The request does not match version 1 (${issue?.path.join('.') || 'request'}: ${issue?.message ?? 'invalid'}).`,
          index !== undefined ? { index } : {}
        )
      }
      const inbox = getExternalInboxService({ create: false })
      if (!inbox) {
        return refusal('unauthorized', 'This key does not open that route.')
      }
      return inbox.enqueue({ request: parsed.data, key: params.key })
    }
  }),
  defineMethod({
    name: M.status,
    ...base,
    params: ExternalInboxStatusParams,
    handler: async (params, ctx) => {
      const refused = externalInboxCallerRefusal(ctx)
      if (refused) {
        return refused
      }
      const status = await getExternalInboxService({ create: false })?.status({
        ...(params.route_id ? { routeId: params.route_id } : {}),
        key: params.key,
        ...(params.receipt_id ? { receiptId: params.receipt_id } : {}),
        ...(params.external_ids ? { externalIds: params.external_ids } : {})
      })
      return status
        ? { ok: true as const, ...status }
        : {
            ok: false as const,
            code: 'unauthorized',
            message: 'This key does not open that route.'
          }
    }
  }),
  defineMethod({
    name: M.teamChatSet,
    ...base,
    params: ExternalInboxTeamChatSetParams,
    handler: (params, ctx) =>
      admin(ctx, async () => {
        const resolved = await resolveChat(ctx, params.chat)
        if (!resolved.ok) {
          return resolved
        }
        const { orcaSessionId, chatLabel } = resolved.binding
        const project = params.project ?? resolved.binding.workspace
        const answer = setTeamOrchestrator(
          service().db,
          { orcaSessionId, chatLabel, owner: params.owner, project },
          Date.now()
        )
        return answer.ok
          ? { ok: true as const, chat: chatLabel, owner: params.owner, project }
          : answer
      })
  }),
  defineMethod({
    name: M.teamChatRemove,
    ...base,
    params: ExternalInboxTeamChatRemoveParams,
    handler: (params, ctx) =>
      admin(ctx, async () => {
        const resolved = await resolveChat(ctx, params.chat)
        if (!resolved.ok) {
          return resolved
        }
        const removed = removeTeamOrchestrator(service().db, resolved.binding.orcaSessionId)
        return { ok: true as const, removed }
      })
  }),
  defineMethod({
    name: M.teamHostKey,
    ...base,
    params: ExternalInboxTeamHostKeyParams,
    handler: (_params, ctx) =>
      admin(ctx, async () => {
        const hostPublicKeyB64 = await readTeamHostKey()
        return hostPublicKeyB64
          ? { ok: true as const, hostPublicKeyB64, hostLabel: localHostLabel() }
          : {
              ok: false as const,
              code: 'host_key_unavailable',
              message: 'This Orca has no E2EE key yet; start `orca serve` once, then retry.'
            }
      })
  })
]
