// Overhedge: editing a plugin task on the Tasks page (feature `detail-edit`); see
// docs/reference/plugin-authoring.md "Editing a task".
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { pluginHexColorSchema } from './plugin-status-color'

/** The page draws `fields` and `edit` of a `get` answer and runs the operations below. */
export const PLUGIN_TASK_SOURCE_DETAIL_EDIT_FEATURE = 'detail-edit'

export const PLUGIN_TASK_FIELD_VALUE_LIMIT = 100
export const PLUGIN_TASK_EDIT_OPTION_LIMIT = 2000
export const PLUGIN_TASK_COMMENT_PAGE_LIMIT = 100
export const PLUGIN_TASK_COMMENT_MAX_CHARS = 64 * 1024

const colorSchema = lazyZodSchema(() => pluginHexColorSchema.optional().catch(undefined))

/** A tag, person or priority: `value` is what an operation sends, `label` what the page shows. */
export const pluginTaskFieldOptionSchema = lazyZodSchema(() =>
  z.object({
    value: z.string().min(1).max(256),
    label: z.string().min(1).max(256),
    color: colorSchema
  })
)

export type PluginTaskFieldOption = z.infer<typeof pluginTaskFieldOptionSchema>

function isCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/** A day on the person's calendar, so no time zone can shift it; `time` only when one is set. */
export const pluginTaskDueSchema = lazyZodSchema(() =>
  z.object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
      .refine(isCalendarDate, 'must be a real date'),
    time: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'must be HH:mm')
      .optional()
  })
)

export type PluginTaskDue = z.infer<typeof pluginTaskDueSchema>

const fieldValuesSchema = lazyZodSchema(() =>
  z.array(pluginTaskFieldOptionSchema).max(PLUGIN_TASK_FIELD_VALUE_LIMIT)
)

/** The current values. A malformed one is dropped, so the rest of the detail still shows. */
export const pluginTaskFieldsSchema = lazyZodSchema(() =>
  z.object({
    tags: fieldValuesSchema.optional().catch(undefined),
    assignees: fieldValuesSchema.optional().catch(undefined),
    /** Null: the item has none. */
    priority: pluginTaskFieldOptionSchema.nullable().optional().catch(undefined),
    due: pluginTaskDueSchema.nullable().optional().catch(undefined)
  })
)

export type PluginTaskFields = z.infer<typeof pluginTaskFieldsSchema>

/** Option lists with the same `scope` are asked for once per session; without it, per item. */
const optionScopeSchema = lazyZodSchema(() => z.string().min(1).max(256).optional())

/** What the source can change on this item. An absent (or malformed) entry shows no control. */
export const pluginTaskEditSupportSchema = lazyZodSchema(() =>
  z.object({
    tags: z
      .object({
        scope: optionScopeSchema,
        /** `tags.add` also takes a new tag's label. */
        create: z.boolean().optional()
      })
      .optional()
      .catch(undefined),
    assignees: z.object({ scope: optionScopeSchema }).optional().catch(undefined),
    priority: z
      .object({
        options: z.array(pluginTaskFieldOptionSchema).min(1).max(50),
        /** `priority.set` also takes null. */
        clearable: z.boolean().optional()
      })
      .optional()
      .catch(undefined),
    due: z.object({}).optional().catch(undefined),
    comments: z
      .object({
        /** `comments.add` works too; without it the comments are read-only. */
        add: z.boolean().optional()
      })
      .optional()
      .catch(undefined)
  })
)

export type PluginTaskEditSupport = z.infer<typeof pluginTaskEditSupportSchema>

export const pluginTaskCommentSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().min(1).max(256),
    author: z.string().min(1).max(256).optional(),
    bodyMarkdown: z.string().max(PLUGIN_TASK_COMMENT_MAX_CHARS),
    /** ISO-8601 date-time. */
    createdAt: z.string().min(1).max(64).optional(),
    replyCount: z.number().int().nonnegative().optional()
  })
)

export type PluginTaskComment = z.infer<typeof pluginTaskCommentSchema>

/**
 * Operations the page sends to `action`. Their ids have a dot, which a source's own (kebab-case)
 * action id cannot have, so the two never collide.
 */
export type PluginTaskOperationParams = {
  'tags.options': object
  'tags.add': { value: string }
  'tags.remove': { value: string }
  'assignees.options': object
  'assignees.add': { value: string }
  'assignees.remove': { value: string }
  'priority.set': { value: string | null }
  'due.set': { due: PluginTaskDue | null }
  'comments.list': { cursor?: string }
  'comments.add': { text: string }
}

export type PluginTaskOperationId = keyof PluginTaskOperationParams

/** An accepted change: anything the source answers is ignored, a refusal is a thrown error. */
const acceptedSchema = lazyZodSchema(() => z.unknown().transform(() => null))

const optionsResultSchema = lazyZodSchema(() =>
  z.object({
    options: z.array(pluginTaskFieldOptionSchema).max(PLUGIN_TASK_EDIT_OPTION_LIMIT)
  })
)

/** Newest first; `nextCursor` asks for the older ones. */
const commentPageSchema = lazyZodSchema(() =>
  z.object({
    comments: z.array(pluginTaskCommentSchema).max(PLUGIN_TASK_COMMENT_PAGE_LIMIT),
    nextCursor: z.string().min(1).max(1024).optional()
  })
)

export type PluginTaskCommentPage = z.infer<typeof commentPageSchema>

const commentAddedSchema = lazyZodSchema(() => z.object({ comment: pluginTaskCommentSchema }))

export type PluginTaskOperationResults = {
  'tags.options': { options: PluginTaskFieldOption[] }
  'tags.add': null
  'tags.remove': null
  'assignees.options': { options: PluginTaskFieldOption[] }
  'assignees.add': null
  'assignees.remove': null
  'priority.set': null
  'due.set': null
  'comments.list': PluginTaskCommentPage
  'comments.add': { comment: PluginTaskComment }
}

export const PLUGIN_TASK_OPERATION_RESULT_SCHEMAS: {
  [Id in PluginTaskOperationId]: z.ZodType<PluginTaskOperationResults[Id]>
} = {
  'tags.options': optionsResultSchema,
  'tags.add': acceptedSchema,
  'tags.remove': acceptedSchema,
  'assignees.options': optionsResultSchema,
  'assignees.add': acceptedSchema,
  'assignees.remove': acceptedSchema,
  'priority.set': acceptedSchema,
  'due.set': acceptedSchema,
  'comments.list': commentPageSchema,
  'comments.add': commentAddedSchema
}
