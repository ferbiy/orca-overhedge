// Overhedge: `agent.chatSendLimit` (the limits and audit line behind `orca chat send | reply`) and
// `agent.hubRelayComputers` (the paired computers a server can relay through). See OVERHEDGE.md,
// "Chat send limits and hub relay".
//
// The CLI is a short-lived process, so its counts live here, in the host process it talks to.
import { defineMethod } from '../../core'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { connectedClientRosters } from '../../../orchestration/federation/client-asks/client-ask-listeners'
import {
  CHAT_SEND_LIMIT_METHOD,
  ChatSendLimitParams,
  HUB_RELAY_COMPUTERS_METHOD,
  HubRelayComputersParams,
  type ChatSendLimitResult,
  type HubRelayComputersResult
} from '../../../../../shared/chat-routing/chat-send-limit-contract'
import { HUB_RELAY_QUEUE_TTL_MS } from '../../../../../shared/chat-routing/hub-relay-address'
import { auditChatSend, chatSendLimits } from '../../../../chat-routing/chat-send-limits'
import { HUB_RELAY_HIDDEN } from '../../../../../shared/chat-routing/overhedge-hidden-features'
import { HUB_RELAY_CARD_METHODS } from './hub-relay-card-method'

// Loaded on first use, so the agent methods never pull the orchestration mail code in at startup.
const hubRelayQueue = () => import('../../../../chat-routing/hub-relay-queue')

/** Who a reply goes to: the sender of the message it answers, as this host stored it. */
function replyRecipient(runtime: OrcaRuntimeService, messageId: string): string | null {
  try {
    const row = runtime
      .getOrchestrationDb()
      .db.prepare('SELECT from_handle FROM messages WHERE id = ?')
      .get(messageId)
    return row && typeof row.from_handle === 'string' ? row.from_handle : null
  } catch {
    return null
  }
}

function hubRelayComputersMethod() {
  return defineMethod({
    name: HUB_RELAY_COMPUTERS_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: HubRelayComputersParams,
    handler: (_params, ctx): HubRelayComputersResult => ({
      computers: connectedClientRosters(ctx.runtime).map((client) => ({
        name: client.name,
        onClient: client.onClient
      }))
    })
  })
}

export const CHAT_SEND_LIMIT_METHODS = [
  defineMethod({
    name: CHAT_SEND_LIMIT_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ChatSendLimitParams,
    handler: async (params, ctx): Promise<ChatSendLimitResult> => {
      const queue = await hubRelayQueue()
      // Queued relays past their TTL are settled whenever a chat send passes through.
      queue.expireQueuedHubRelays(ctx.runtime)
      const sender = ctx.orchestrationCaller?.address ?? params.from ?? 'person'
      const target = params.replyTo
        ? (replyRecipient(ctx.runtime, params.replyTo) ?? `reply:${params.replyTo}`)
        : (params.to ?? 'unknown')
      const host = params.host ?? 'local'
      const recipient = `${target}@${host}`
      if (params.action === 'check') {
        return chatSendLimits.check(sender, recipient, params.name ?? target)
      }
      chatSendLimits.record(sender, recipient)
      auditChatSend({
        role: 'sender',
        path: params.path ?? (params.replyTo ? 'chat-reply' : 'chat-send'),
        host,
        target,
        route: params.route ?? 'local',
        length: params.length ?? 0,
        outcome: 'sent'
      })
      if (params.route === 'hub') {
        queue.scheduleQueuedHubRelayExpiry(ctx.runtime, Date.now() + HUB_RELAY_QUEUE_TTL_MS)
      }
      return { ok: true }
    }
  }),
  // While hidden (overhedge-hidden-features.ts) none is registered: `orca chat send` sees
  // method_not_found and refuses the hub route as on an old build, and no relay card is listed.
  ...(HUB_RELAY_HIDDEN ? [] : [hubRelayComputersMethod(), ...HUB_RELAY_CARD_METHODS])
]
