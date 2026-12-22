// Overhedge: params of the `accounts.claudeAccountRule*` methods. See OVERHEDGE.md, "Account rules".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const id = () => z.string().min(1).max(512)

const trigger = () =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('limit'), window: z.enum(['5h', 'weekly', 'any']) }),
    z.object({ kind: z.literal('time'), at: z.number().int().positive() }),
    z.object({
      kind: z.literal('cron'),
      cron: z.string().min(1).max(200),
      timezone: z.string().min(1).max(100).optional()
    }),
    z.object({
      kind: z.literal('usage'),
      window: z.enum(['5h', 'weekly']),
      percent: z.number().int().min(1).max(100)
    })
  ])

// Not strict: a newer client's extra fields must not break an older host's read.
export const ClaudeAccountRulesParams = lazyZodSchema(() =>
  z.object({
    chatId: id().optional(),
    /** Only switch events after this epoch ms. */
    eventsSince: z.number().int().min(0).optional()
  })
)

export const ClaudeAccountRuleAddParams = lazyZodSchema(() =>
  z
    .object({
      chatId: id(),
      trigger: trigger(),
      /** An account id or email, or `next`. */
      to: id(),
      fallbacks: z.array(id()).max(16).optional(),
      /** Replace this chat's other rules with the same trigger kind. */
      replace: z.boolean().optional()
    })
    .strict()
)

export const ClaudeAccountRuleRemoveParams = lazyZodSchema(() =>
  z
    .object({
      ids: z.array(id()).max(256).optional(),
      /** Every rule of this chat (or `default`). */
      chatId: id().optional()
    })
    .strict()
)

export const ClaudeAccountRuleSettingsParams = lazyZodSchema(() =>
  z
    .object({
      /** Account ids or emails; an empty list allows every account. */
      allowedAccounts: z.array(id()).max(64).optional(),
      mail: z.enum(['off', 'coordinators', 'all']).optional(),
      followLimits: z.enum(['auto', 'on', 'off']).optional(),
      notify: z.boolean().optional()
    })
    .strict()
)
