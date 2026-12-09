// Overhedge: `accounts.claudeChatAccounts`, the chat header's Account pill. See OVERHEDGE.md,
// "Account pill".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

// Not strict: a newer client's extra fields must not break an older host's read.
export const ClaudeChatAccountsParams = lazyZodSchema(() =>
  z.object({
    chatIds: z.array(z.string().min(1).max(512)).max(256)
  })
)
