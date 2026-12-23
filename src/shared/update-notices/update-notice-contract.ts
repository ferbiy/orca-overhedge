// Update notices from other tools on an Orca host. Author contract: docs/reference/update-notices.md.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const UPDATE_NOTICE_METHOD = {
  list: 'updateNotices.list',
  subscribe: 'updateNotices.subscribe',
  unsubscribe: 'updateNotices.unsubscribe',
  start: 'updateNotices.start',
  dismissRun: 'updateNotices.dismissRun'
} as const

export const UPDATE_NOTICE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/

// Control and bidi characters could make the shown command differ from the one that runs.
// oxlint-disable-next-line no-control-regex -- these are the characters being refused.
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/

const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !UNSAFE_TEXT.test(value), 'must be one line of plain text')

const manualSteps = () => z.array(line(500)).max(20)

export const UpdateNoticeCommandSchema = lazyZodSchema(() =>
  z
    .array(
      z
        .string()
        .max(4_096)
        .refine((value) => !UNSAFE_TEXT.test(value), 'must not hold control characters')
    )
    .min(1)
    .max(64)
    .refine((command) => command[0] !== '', 'must name a program')
)

export const UpdateNoticeFileSchema = lazyZodSchema(() =>
  z.object({
    schema: z.literal(1),
    id: z.string().regex(UPDATE_NOTICE_ID),
    name: line(80),
    installed: line(80),
    available: line(80),
    updateAvailable: z.boolean(),
    important: z.boolean(),
    notes: z.string().max(16_384),
    releaseUrl: z
      .url({ protocol: /^https$/ })
      .max(2_048)
      .optional(),
    command: UpdateNoticeCommandSchema.optional(),
    manualSteps: manualSteps().optional()
  })
)
export type UpdateNotice = Omit<z.infer<typeof UpdateNoticeFileSchema>, 'schema'>

export const UpdateNoticeProgressSchema = lazyZodSchema(() =>
  z.object({
    step: z.number().int().min(0).max(10_000),
    steps: z.number().int().min(1).max(10_000),
    label: z.string().trim().max(200),
    state: z.enum(['running', 'done', 'action-required', 'failed']),
    updatedAt: z.iso.datetime({ offset: true }),
    manualSteps: manualSteps().optional()
  })
)
export type UpdateNoticeProgress = z.infer<typeof UpdateNoticeProgressSchema>

export const UpdateNoticeRunSchema = lazyZodSchema(() =>
  z.object({
    runId: z.string(),
    /** The `available` version the person clicked Update for. */
    version: z.string(),
    startedAt: z.number(),
    outcome: z.enum(['running', 'succeeded', 'action-required', 'failed']),
    /** Null while it runs, and when it ended without one: a killed terminal or a restarted host. */
    exitCode: z.number().nullable(),
    progress: z.object({ step: z.number(), steps: z.number(), label: z.string() }).nullable(),
    manualSteps: z.array(z.string()),
    terminal: z.object({ handle: z.string(), ptyId: z.string().nullable() }).nullable()
  })
)
export type UpdateNoticeRun = z.infer<typeof UpdateNoticeRunSchema>

const UpdateNoticeToolSchema = lazyZodSchema(() =>
  z.object({
    id: z.string(),
    name: z.string(),
    installed: z.string(),
    available: z.string(),
    updateAvailable: z.boolean(),
    important: z.boolean(),
    notes: z.string(),
    releaseUrl: z.string().optional(),
    command: z.array(z.string()).optional(),
    manualSteps: z.array(z.string()).optional(),
    run: UpdateNoticeRunSchema.nullable()
  })
)
export type UpdateNoticeTool = z.infer<typeof UpdateNoticeToolSchema>

export const UpdateNoticeSnapshotSchema = lazyZodSchema(() =>
  z.object({ tools: z.array(UpdateNoticeToolSchema) })
)
export type UpdateNoticeSnapshot = z.infer<typeof UpdateNoticeSnapshotSchema>

export type UpdateNoticeStartResult =
  | { ok: true; runId: string }
  | {
      ok: false
      reason: 'person-only' | 'changed' | 'running' | 'failed'
      message: string
    }

/** The exit code decides; the progress file only says whether a clean exit still needs a person. */
export function updateNoticeOutcome(input: {
  exitCode: number | null
  alive: boolean
  progress: Pick<UpdateNoticeProgress, 'state'> | null
}): UpdateNoticeRun['outcome'] {
  if (input.exitCode === null) {
    return input.alive ? 'running' : 'failed'
  }
  if (input.exitCode !== 0) {
    return 'failed'
  }
  return input.progress?.state === 'action-required' ? 'action-required' : 'succeeded'
}
