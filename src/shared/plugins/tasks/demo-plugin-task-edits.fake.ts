// Overhedge: a fake tracker's editing (feature `detail-edit`) for the demo task source, written the
// way a plugin worker would. Tests and fixtures only.
import {
  pluginTaskDueSchema,
  type PluginTaskComment,
  type PluginTaskDue,
  type PluginTaskFieldOption
} from './plugin-task-edit-schema'

const TAGS: PluginTaskFieldOption[] = [
  { value: 'api', label: 'api', color: '#5f55ee' },
  { value: 'billing', label: 'billing', color: '#0f9d9f' },
  { value: 'customer-request', label: 'customer request', color: '#f8ae00' },
  { value: 'docs', label: 'docs' },
  { value: 'infra', label: 'infra', color: '#ee5e99' }
]
const PEOPLE: PluginTaskFieldOption[] = [
  { value: 'u1', label: 'Alex Doe' },
  { value: 'u2', label: 'Kim Poe' },
  { value: 'u3', label: 'Sam Roe' }
]
const PRIORITIES: PluginTaskFieldOption[] = [
  { value: 'urgent', label: 'Urgent', color: '#f50000' },
  { value: 'high', label: 'High', color: '#f8ae00' },
  { value: 'normal', label: 'Normal', color: '#6fddff' },
  { value: 'low', label: 'Low', color: '#d8d8d8' }
]
const COMMENT_PAGE = 2

export type DemoTaskEdits = {
  tags: string[]
  assignees: string[]
  priority: string | null
  due: PluginTaskDue | null
  /** Newest first. */
  comments: PluginTaskComment[]
}

function pick(options: PluginTaskFieldOption[], value: unknown): PluginTaskFieldOption {
  const found = options.find((option) => option.value === value)
  if (!found) {
    throw new Error(`unknown value ${String(value)}`)
  }
  return found
}

/** What a `get` answer adds for a page that sends the `detail-edit` feature. */
export function demoTaskEditDetail(edits: DemoTaskEdits) {
  return {
    fields: {
      tags: edits.tags.map((value) => pick(TAGS, value)),
      assignees: edits.assignees.map((value) => pick(PEOPLE, value)),
      priority: edits.priority ? pick(PRIORITIES, edits.priority) : null,
      due: edits.due
    },
    edit: {
      tags: { scope: 'space:1' },
      assignees: { scope: 'space:1' },
      priority: { options: PRIORITIES, clearable: true },
      due: {},
      comments: { add: true }
    }
  }
}

/** Runs one of the page's operations; undefined when the action is the source's own. */
export function runDemoTaskEdit(edits: DemoTaskEdits, args: Record<string, unknown>): unknown {
  switch (args.actionId) {
    case 'tags.options':
      return { options: TAGS }
    case 'assignees.options':
      return { options: PEOPLE }
    case 'tags.add':
      edits.tags.push(pick(TAGS, args.value).value)
      return {}
    case 'tags.remove':
      edits.tags = edits.tags.filter((value) => value !== args.value)
      return {}
    case 'assignees.add':
      edits.assignees.push(pick(PEOPLE, args.value).value)
      return {}
    case 'assignees.remove':
      edits.assignees = edits.assignees.filter((value) => value !== args.value)
      return {}
    case 'priority.set':
      edits.priority = args.value === null ? null : pick(PRIORITIES, args.value).value
      return {}
    case 'due.set':
      edits.due = args.due === null ? null : pluginTaskDueSchema.parse(args.due)
      return {}
    case 'comments.list': {
      const start = Number(args.cursor ?? 0)
      const next = start + COMMENT_PAGE
      return {
        comments: edits.comments.slice(start, next),
        ...(next < edits.comments.length ? { nextCursor: String(next) } : {})
      }
    }
    case 'comments.add': {
      const comment = {
        id: `c${edits.comments.length + 1}`,
        author: 'Alex Doe',
        bodyMarkdown: String(args.text),
        createdAt: new Date().toISOString()
      }
      edits.comments.unshift(comment)
      return { comment }
    }
    default:
      return undefined
  }
}
