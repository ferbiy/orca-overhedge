// Overhedge: the hub relay's own card on this computer (the hub): a relay from server A to server B
// that waits for a person, shown above the asking chat's composer when that chat on A is open here.
// See OVERHEDGE.md, "Chat send limits and hub relay".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const HUB_RELAY_CARDS_METHOD = 'agent.hubRelayCards'
export const HUB_RELAY_DECIDE_METHOD = 'agent.decideHubRelayCard'

export type HubRelayCard = {
  messageId: string
  /** Server A, the pairing the relay came under. */
  environmentId: string
  /** A's name as this computer's catalog has it; null when it can't be read. */
  serverName: string | null
  /** The chat on A that asked (its `orca_session_id:` address). */
  rootSession: string
  /** Who on A sent it, one display line. */
  from: string
  /** The chat on B it is for. */
  target: string
  targetEnvironmentId: string
  targetServerName: string
  subject: string
  createdAt: string
}

export type HubRelayCardList = { cards: HubRelayCard[] }

export const HubRelayCardsParams = lazyZodSchema(() => z.object({}))

export const HubRelayDecideParams = lazyZodSchema(() =>
  z.object({
    messageId: z.string().min(1).max(200),
    decision: z.enum(['once', 'always', 'deny'])
  })
)

const CardAnswer = lazyZodSchema(() =>
  z.object({
    cards: z.array(
      z.object({
        messageId: z.string().min(1),
        environmentId: z.string().min(1),
        serverName: z.string().nullable(),
        rootSession: z.string(),
        from: z.string(),
        target: z.string(),
        targetEnvironmentId: z.string(),
        targetServerName: z.string(),
        subject: z.string(),
        createdAt: z.string()
      })
    )
  })
)

export function parseHubRelayCardList(answer: unknown): HubRelayCardList | null {
  const parsed = CardAnswer.safeParse(answer)
  return parsed.success ? parsed.data : null
}
