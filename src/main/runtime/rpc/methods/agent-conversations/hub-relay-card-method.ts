// Overhedge: the hub relay's own card on this computer: `agent.hubRelayCards` lists the relays
// waiting for a person, `agent.decideHubRelayCard` answers one (a person only, never an agent). See
// OVERHEDGE.md, "Chat send limits and hub relay".
import { defineMethod } from '../../core'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { isPersonCaller } from '../orchestration/access/worker-approval-access'
import { pairedServerLabel } from '../../../orchestration/federation/paired-server-asks/paired-server-display-name'
import { listHubRelayCards } from '../../../../chat-routing/hub-relay-card-store'
import {
  HUB_RELAY_CARDS_METHOD,
  HUB_RELAY_DECIDE_METHOD,
  HubRelayCardsParams,
  HubRelayDecideParams,
  type HubRelayCardList
} from '#shared/chat-routing/hub-relay-card-contract'

// Loaded on first use: the decisions pull in the paired-server loop.
const hubRelayCards = () => import('../../../../chat-routing/hub-relay-cards')

export const HUB_RELAY_CARD_METHODS = [
  defineMethod({
    name: HUB_RELAY_CARDS_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: HubRelayCardsParams,
    handler: async (_params, ctx): Promise<HubRelayCardList> => {
      const rows = listHubRelayCards(ctx.runtime.parts.orchestration.getOrchestrationDb())
      if (rows.length === 0) {
        return { cards: [] }
      }
      const { hubRelayCardView } = await hubRelayCards()
      const names = new Map<string, string | null>()
      for (const environmentId of new Set(rows.map((row) => row.environment_id))) {
        names.set(
          environmentId,
          await ctx.runtime.parts.orchestration
            .resolveOrchestrationWorkerServer(environmentId)
            .then((server) => pairedServerLabel(server).name)
            .catch(() => null)
        )
      }
      return {
        cards: rows.flatMap(
          (row) => hubRelayCardView(row, names.get(row.environment_id) ?? null) ?? []
        )
      }
    }
  }),
  defineMethod({
    name: HUB_RELAY_DECIDE_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: HubRelayDecideParams,
    handler: async (params, ctx) => {
      if (!isPersonCaller(ctx)) {
        throw new OrchestrationError(
          'approval_requires_person',
          'Only a person on this computer can answer a hub relay. Nothing was changed.',
          { effectsApplied: false }
        )
      }
      const { decideHubRelayCard } = await hubRelayCards()
      return { decided: await decideHubRelayCard(ctx.runtime, params.messageId, params.decision) }
    }
  })
]
