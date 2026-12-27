// Overhedge: optimistic edits of a plugin task's fields; see docs/reference/plugin-authoring.md
// "Editing a task".
import type {
  PluginTaskDue,
  PluginTaskFieldOption,
  PluginTaskFields
} from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import type { PluginTaskItem } from '../../../../../shared/plugins/tasks/plugin-task-source-schema'
import {
  invokePluginTaskOperation,
  type PluginCommandInvoker,
  type PluginTaskSourceTarget
} from './plugin-task-source-client'
import { errorMessage } from '../../../../../shared/errors/error-message'

export type PluginTaskFieldEdit =
  | { field: 'tags' | 'assignees'; change: 'add' | 'remove'; option: PluginTaskFieldOption }
  | { field: 'priority'; option: PluginTaskFieldOption | null }
  | { field: 'due'; due: PluginTaskDue | null }

export type PluginTaskFieldName = PluginTaskFieldEdit['field']

/** The fields after an edit; the same object when it changes nothing. */
export function applyPluginTaskFieldEdit(
  fields: PluginTaskFields,
  edit: PluginTaskFieldEdit
): PluginTaskFields {
  switch (edit.field) {
    case 'priority':
      return fields.priority?.value === edit.option?.value
        ? fields
        : { ...fields, priority: edit.option }
    case 'due':
      return fields.due?.date === edit.due?.date && fields.due?.time === edit.due?.time
        ? fields
        : { ...fields, due: edit.due }
    case 'tags':
    case 'assignees': {
      const current = fields[edit.field] ?? []
      const present = current.some((option) => option.value === edit.option.value)
      if (present === (edit.change === 'add')) {
        return fields
      }
      const next = present
        ? current.filter((option) => option.value !== edit.option.value)
        : [...current, edit.option]
      return { ...fields, [edit.field]: next }
    }
  }
}

function sendEdit(
  target: PluginTaskSourceTarget,
  itemId: string,
  edit: PluginTaskFieldEdit,
  invoke: PluginCommandInvoker | undefined
): Promise<null> {
  switch (edit.field) {
    case 'priority':
      return invokePluginTaskOperation(
        target,
        itemId,
        'priority.set',
        { value: edit.option?.value ?? null },
        invoke
      )
    case 'due':
      return invokePluginTaskOperation(target, itemId, 'due.set', { due: edit.due }, invoke)
    case 'tags':
    case 'assignees':
      return invokePluginTaskOperation(
        target,
        itemId,
        `${edit.field}.${edit.change}`,
        { value: edit.option.value },
        invoke
      )
  }
}

/** The list row with the edited values, so it follows an edit without asking the source again. */
export function withPluginTaskFields(
  item: PluginTaskItem,
  fields: PluginTaskFields
): PluginTaskItem {
  const next = { ...item }
  if (fields.priority !== undefined) {
    next.priority = fields.priority?.label
  }
  if (fields.assignees) {
    next.owner = fields.assignees.map((person) => person.label).join(', ') || undefined
  }
  if (fields.tags) {
    next.labels = fields.tags.map((tag) => tag.label)
  }
  return next
}

export type PluginTaskFieldEditorState = {
  /** What to show: the source's values with the edits still on their way. */
  fields: PluginTaskFields | null
  errors: Partial<Record<PluginTaskFieldName, string>>
}

export type PluginTaskFieldEditor = {
  subscribe: (listener: () => void) => () => void
  getState: () => PluginTaskFieldEditorState
  edit: (edit: PluginTaskFieldEdit) => void
  dismissError: (field: PluginTaskFieldName) => void
  /** Take before asking the source for the item, and pass to `rebase` with its answer. */
  mark: () => number
  rebase: (fields: PluginTaskFields | null, mark: number) => void
}

type NumberedEdit = { id: number; edit: PluginTaskFieldEdit }

/**
 * Shows an edit at once and sends it. A refused one is dropped, which alone puts its value back:
 * the source's values and the other edits are kept apart, so nothing else moves. Edits of one
 * field are sent in order, so two quick picks cannot land swapped.
 */
export function createPluginTaskFieldEditor(args: {
  target: PluginTaskSourceTarget
  itemId: string
  onCommitted?: (fields: PluginTaskFields) => void
  /** A refusal after the pane closed, where no inline error can show. */
  onUnseenError?: (message: string) => void
  invoke?: PluginCommandInvoker
}): PluginTaskFieldEditor {
  const { target, itemId, onCommitted, onUnseenError, invoke } = args
  const listeners = new Set<() => void>()
  const queues = new Map<PluginTaskFieldName, Promise<void>>()
  let base: PluginTaskFields | null = null
  let pending: NumberedEdit[] = []
  let committed: NumberedEdit[] = []
  let commits = 0
  let lastId = 0
  let state: PluginTaskFieldEditorState = { fields: null, errors: {} }

  const publish = (errors = state.errors): void => {
    state = {
      fields:
        base && pending.reduce((fields, { edit }) => applyPluginTaskFieldEdit(fields, edit), base),
      errors
    }
    listeners.forEach((listener) => listener())
  }
  const withoutError = (field: PluginTaskFieldName): PluginTaskFieldEditorState['errors'] => {
    const { [field]: _cleared, ...rest } = state.errors
    return rest
  }

  const send = async ({ id, edit }: NumberedEdit): Promise<void> => {
    try {
      await sendEdit(target, itemId, edit, invoke)
      pending = pending.filter((entry) => entry.id !== id)
      committed.push({ id: ++commits, edit })
      base = base && applyPluginTaskFieldEdit(base, edit)
      publish()
      if (base) {
        onCommitted?.(base)
      }
    } catch (error) {
      const message = errorMessage(error)
      pending = pending.filter((entry) => entry.id !== id)
      publish({ ...state.errors, [edit.field]: message })
      if (listeners.size === 0) {
        onUnseenError?.(message)
      }
    }
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getState: () => state,
    edit: (edit) => {
      if (!state.fields || applyPluginTaskFieldEdit(state.fields, edit) === state.fields) {
        return
      }
      const entry = { id: ++lastId, edit }
      pending.push(entry)
      publish(withoutError(edit.field))
      const previous = queues.get(edit.field) ?? Promise.resolve()
      queues.set(
        edit.field,
        previous.then(() => send(entry))
      )
    },
    dismissError: (field) => publish(withoutError(field)),
    mark: () => commits,
    rebase: (fields, mark) => {
      // Why: an answer asked for before an edit was accepted may not have it yet.
      committed = committed.filter((entry) => entry.id > mark)
      base =
        fields && committed.reduce((next, { edit }) => applyPluginTaskFieldEdit(next, edit), fields)
      publish()
    }
  }
}
