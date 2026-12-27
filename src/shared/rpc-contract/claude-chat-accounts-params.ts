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

export const ClaudeChatMigrationParams = lazyZodSchema(() =>
  z
    .object({
      to: z.string().min(1).max(512).optional(),
      unpin: z.boolean().optional(),
      chatIds: z.array(z.string().min(1).max(512)).max(512).optional(),
      withWorkersOf: z.array(z.string().min(1).max(512)).max(64).optional(),
      allOn: z.string().min(1).max(512).optional(),
      inWorkspaces: z.array(z.string().min(1).max(1024)).max(256).optional(),
      dryRun: z.boolean().optional(),
      restart: z.boolean().optional(),
      yes: z.boolean().optional(),
      timeoutSeconds: z.number().int().min(0).max(3600).optional()
    })
    .strict()
)
