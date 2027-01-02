// Overhedge: params of `overhedge.selfUpdate.*`. See src/shared/overhedge-self-update/self-update-contract.ts.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeSelfUpdateStatusParams = lazyZodSchema(() =>
  z.object({ check: z.enum(['if-due', 'now']).optional() })
)

export const OverhedgeSelfUpdatePrefsParams = lazyZodSchema(() =>
  z.object({ checkEnabled: z.boolean().optional(), autoInstall: z.boolean().optional() })
)

export const OverhedgeSelfUpdateInstallParams = lazyZodSchema(() =>
  z.object({ tag: z.string().min(1), restartWithWorkingAgents: z.boolean().optional() })
)
