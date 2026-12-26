// Update notices from other tools on an Orca host. Author contract: docs/reference/update-notices.md.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const UPDATE_NOTICE_METHOD = {
  list: 'updateNotices.list',
  subscribe: 'updateNotices.subscribe',
  unsubscribe: 'updateNotices.unsubscribe',
  start: 'updateNotices.start',
  choose: 'updateNotices.choose',
  dismissRun: 'updateNotices.dismissRun'
} as const

export const UPDATE_NOTICE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/

// Unseen or reordering characters could make the shown command differ from the one that runs.
const UNSAFE_TEXT = /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u
/** They only choose how the emoji before them looks. */
const EMOJI_STYLE = /[\ufe0e\ufe0f]/g

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      (value) => !UNSAFE_TEXT.test(value.replace(EMOJI_STYLE, '')),
      'must be one line of plain text'
    )

const line = (max: number) => text(max).min(1)

const manualSteps = () => z.array(line(500)).max(20)

/** Short enough to read in full on the card before clicking. */
const MAX_COMMAND_CHARACTERS = 1_000

export const UpdateNoticeCommandSchema = lazyZodSchema(() =>
  z
    .array(
      z
        .string()
        .refine((value) => !UNSAFE_TEXT.test(value), 'must not hold control or unseen characters')
    )
    .min(1)
    .max(32)
    .refine((command) => command[0] !== '', 'must name a program')
    .refine(
      (command) => command.join(' ').length <= MAX_COMMAND_CHARACTERS,
      `must be at most ${MAX_COMMAND_CHARACTERS} characters in all`
    )
)

/** Why a Windows host won't run a command: PowerShell could hand these over changed. */
const UpdateNoticeCommandProblemSchema = lazyZodSchema(() =>
  z.enum(['windows-program', 'windows-arguments'])
)
export type UpdateNoticeCommandProblem = z.infer<typeof UpdateNoticeCommandProblemSchema>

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

/** A button on the running card; `input` is typed into the command's terminal, then Enter. */
const UpdateNoticeChoiceSchema = lazyZodSchema(() => z.object({ label: line(40), input: line(80) }))
export type UpdateNoticeChoice = z.infer<typeof UpdateNoticeChoiceSchema>

export const UpdateNoticeProgressSchema = lazyZodSchema(() =>
  z.object({
    step: z.number().int().min(0).max(10_000),
    steps: z.number().int().min(1).max(10_000),
    label: text(200),
    state: z.enum(['running', 'done', 'action-required', 'failed']),
    updatedAt: z.iso.datetime({ offset: true }),
    choices: z.array(UpdateNoticeChoiceSchema).max(3).optional(),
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
    /** The command's own words for why it failed; an older host sends none. */
    reason: z.string().optional(),
    progress: z.object({ step: z.number(), steps: z.number(), label: z.string() }).nullable(),
    /** What the command takes right now; an older host sends none. */
    choices: z.array(UpdateNoticeChoiceSchema).optional(),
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
    /** Set when this host refuses to run `command`. */
    commandProblem: UpdateNoticeCommandProblemSchema.optional(),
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

/** The exit code decides; the files only say whether a clean exit still needs a person. */
export function updateNoticeEnd(input: {
  exitCode: number | null
  progress: UpdateNoticeProgress | null
  /** The notice's own steps, for a run whose progress file lists none. */
  noticeSteps: readonly string[]
}): {
  outcome: Exclude<UpdateNoticeRun['outcome'], 'running'>
  reason?: string
  manualSteps: string[]
} {
  if (input.exitCode !== 0) {
    const reason = input.progress?.state === 'failed' && input.progress.label
    return { outcome: 'failed', ...(reason ? { reason } : {}), manualSteps: [] }
  }
  const manualSteps = [...(input.progress?.manualSteps ?? input.noticeSteps)]
  return {
    outcome:
      manualSteps.length > 0 || input.progress?.state === 'action-required'
        ? 'action-required'
        : 'succeeded',
    manualSteps
  }
}
