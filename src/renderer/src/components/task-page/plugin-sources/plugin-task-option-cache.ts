// Overhedge: tag and member lists for the plugin task pickers, asked for when a picker first opens
// and then kept for the session; see docs/reference/plugin-authoring.md "Editing a task".
import type { PluginTaskFieldOption } from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import {
  invokePluginTaskOperation,
  type PluginCommandInvoker,
  type PluginTaskSourceTarget
} from './plugin-task-source-client'

export type PluginTaskOptionRequest = {
  target: PluginTaskSourceTarget
  itemId: string
  field: 'tags' | 'assignees'
  /** Items with the same scope share one list; without it the list is the item's own. */
  scope?: string
}

const MAX_LISTS = 100

type Entry = { loading: Promise<PluginTaskFieldOption[]>; options?: PluginTaskFieldOption[] }

const lists = new Map<string, Entry>()

function sourcePrefix(target: PluginTaskSourceTarget): string {
  return JSON.stringify([target.pluginKey, target.sourceId])
}

function listKey({ target, itemId, field, scope }: PluginTaskOptionRequest): string {
  return `${sourcePrefix(target)}${JSON.stringify([field, scope ?? null, scope ? null : itemId])}`
}

export function cachedPluginTaskOptions(
  request: PluginTaskOptionRequest
): PluginTaskFieldOption[] | undefined {
  return lists.get(listKey(request))?.options
}

export function loadPluginTaskOptions(
  request: PluginTaskOptionRequest,
  invoke?: PluginCommandInvoker
): Promise<PluginTaskFieldOption[]> {
  const key = listKey(request)
  const known = lists.get(key)
  if (known) {
    return known.loading
  }
  const entry: Entry = {
    loading: invokePluginTaskOperation(
      request.target,
      request.itemId,
      `${request.field}.options`,
      {},
      invoke
    ).then(
      ({ options }) => (entry.options = options),
      (error: unknown) => {
        // Why: a failed list must be asked for again the next time the picker opens.
        if (lists.get(key) === entry) {
          lists.delete(key)
        }
        throw error
      }
    )
  }
  lists.set(key, entry)
  const oldest = lists.keys().next().value
  if (lists.size > MAX_LISTS && oldest !== undefined) {
    lists.delete(oldest)
  }
  return entry.loading
}

/** The page's Refresh asks for fresh lists too. */
export function clearPluginTaskOptions(target: PluginTaskSourceTarget): void {
  const prefix = sourcePrefix(target)
  for (const key of lists.keys()) {
    if (key.startsWith(prefix)) {
      lists.delete(key)
    }
  }
}
