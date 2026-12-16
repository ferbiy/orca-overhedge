// Overhedge: `agent.chatSendLimit` and `agent.hubRelayComputers`, the host-side half of `orca chat
// send | reply` limits and hub relay. See OVERHEDGE.md, "Chat send limits and hub relay".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const CHAT_SEND_LIMIT_METHOD = 'agent.chatSendLimit'
export const HUB_RELAY_COMPUTERS_METHOD = 'agent.hubRelayComputers'

const LINE = lazyZodSchema(() => z.string().trim().min(1).max(1000))

// Not strict: a newer client's fields must not break an older host.
export const ChatSendLimitParams = lazyZodSchema(() =>
  z.object({
    /** `check` refuses past a limit and counts nothing; `record` counts a send that went and writes
     *  its audit line. */
    action: z.enum(['check', 'record']),
    /** The sending agent's mail handle as the CLI resolved it; the verified caller wins over it. */
    from: LINE.optional(),
    /** The recipient: its address and host (`<target>@<host>`), or a message to reply to. */
    to: LINE.optional(),
    host: LINE.optional(),
    replyTo: LINE.optional(),
    /** The recipient's name for the refusal ("Too many messages to <name>"). */
    name: LINE.optional(),
    path: z.enum(['chat-send', 'chat-reply']).optional(),
    route: z.string().max(64).optional(),
    length: z.number().int().nonnegative().max(1_000_000).optional()
  })
)

export type ChatSendLimitResult =
  | { ok: true }
  | { ok: false; code: string; message: string; retryInMs?: number }

export const HubRelayComputersParams = lazyZodSchema(() => z.object({}))

/** Computers paired to this host that pulled within the last minute: the hubs it can relay through. */
export type HubRelayComputersResult = {
  computers: { name: string; onClient: string }[]
}
