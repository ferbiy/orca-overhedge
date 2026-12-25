// Overhedge: `agent.chatDirectory`, the chats `orca chat send` can reach. See OVERHEDGE.md, "Send to
// any chat by name".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

// Not strict: a newer client's fields must not break an older host's directory.
export const ChatDirectoryParams = lazyZodSchema(() =>
  z.object({
    /** Read this host only; no paired server is asked. */
    localOnly: z.boolean().optional()
  })
)
