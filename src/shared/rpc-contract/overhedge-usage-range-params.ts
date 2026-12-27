// Overhedge: params of `overhedge.usage.range`. See src/shared/overhedge-usage/usage-range-contract.ts.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const day = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeUsageRangeParams = lazyZodSchema(() =>
  z.object({
    from: day(),
    to: day(),
    scope: z.enum(['orca', 'all']),
    refresh: z.boolean().optional()
  })
)
