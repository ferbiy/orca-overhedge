// Overhedge: which paired servers' chats may message the chats on this desktop. See OVERHEDGE.md,
// "Server -> Mac chat delivery".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const SERVER_CHAT_MAIL_LIST_METHOD = 'agent.serverChatMail'
export const SERVER_CHAT_MAIL_SET_METHOD = 'agent.setServerChatMail'

export type ServerChatMailServer = {
  environmentId: string
  /** The server's name as this computer saved it. */
  name: string
  /** A person here lets that server's chats message the chats here. */
  allowed: boolean
}

export type ServerChatMailList = {
  servers: ServerChatMailServer[]
  /** This window may change it (a person on this computer). */
  canChange: boolean
}

export const ServerChatMailListParams = lazyZodSchema(() => z.object({}))

export const ServerChatMailSetParams = lazyZodSchema(() =>
  z.object({
    environmentId: z.string().min(1).max(200),
    allowed: z.boolean()
  })
)

const listAnswer = lazyZodSchema(() =>
  z.object({
    servers: z.array(
      z.object({ environmentId: z.string().min(1), name: z.string(), allowed: z.boolean() })
    ),
    canChange: z.boolean()
  })
)

export function parseServerChatMailList(answer: unknown): ServerChatMailList | null {
  const parsed = listAnswer.safeParse(answer)
  return parsed.success ? parsed.data : null
}
