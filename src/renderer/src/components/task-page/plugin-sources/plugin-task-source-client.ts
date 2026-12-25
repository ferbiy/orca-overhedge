import {
  pluginTaskSourceCommandId,
  type PluginTaskSourceOperation
} from '../../../../../shared/plugins/tasks/plugin-task-source-commands'
import type {
  PluginTaskOperationId,
  PluginTaskOperationParams,
  PluginTaskOperationResults
} from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import {
  parsePluginTaskOperationResult,
  parsePluginTaskSourceResult,
  type PluginTaskActionParams,
  type PluginTaskListParams,
  type PluginTaskSourceResult
} from '../../../../../shared/plugins/tasks/plugin-task-source-schema'
import { PLUGIN_TASK_SOURCE_FEATURES } from '../../../../../shared/plugins/tasks/plugin-task-source-features'
import { errorMessage } from '../../../../../shared/errors/error-message'

/**
 * Overhedge fork: calls a plugin task source through the plugin's own worker command. The worker
 * runs in this desktop's main process, so this works the same when projects live on a paired
 * Orca server: the plugin reaches its tracker from here, and starting work goes through its
 * `workspace.create`, which takes the project's host.
 */

export type PluginTaskSourceTarget = { pluginKey: string; sourceId: string }

type ParamsFor<O extends PluginTaskSourceOperation> = O extends 'list'
  ? PluginTaskListParams
  : O extends 'get'
    ? { itemId: string }
    : PluginTaskActionParams

export type PluginCommandInvoker = (args: {
  pluginKey: string
  commandId: string
  args?: unknown
}) => Promise<unknown>

const defaultInvoker: PluginCommandInvoker = (args) => window.api.plugins.invokeCommand(args)

export class PluginTaskSourceError extends Error {}

export async function invokePluginTaskSource<O extends PluginTaskSourceOperation>(
  target: PluginTaskSourceTarget,
  operation: O,
  params: ParamsFor<O>,
  invoke: PluginCommandInvoker = defaultInvoker
): Promise<PluginTaskSourceResult<O>> {
  const raw = await callPluginTaskSource(target, operation, params, invoke)
  return acceptResult(operation, parsePluginTaskSourceResult(operation, raw))
}

/** One of the page's own operations on an item (feature `detail-edit`), sent through `action`. */
export async function invokePluginTaskOperation<Id extends PluginTaskOperationId>(
  target: PluginTaskSourceTarget,
  itemId: string,
  operationId: Id,
  params: PluginTaskOperationParams[Id],
  invoke: PluginCommandInvoker = defaultInvoker
): Promise<PluginTaskOperationResults[Id]> {
  const raw = await callPluginTaskSource(
    target,
    'action',
    { ...params, itemId, actionId: operationId },
    invoke
  )
  return acceptResult(operationId, parsePluginTaskOperationResult(operationId, raw))
}

async function callPluginTaskSource(
  target: PluginTaskSourceTarget,
  operation: PluginTaskSourceOperation,
  params: object,
  invoke: PluginCommandInvoker
): Promise<unknown> {
  try {
    return await invoke({
      pluginKey: target.pluginKey,
      commandId: pluginTaskSourceCommandId(target.sourceId, operation),
      // Why: tells the plugin what this page draws (status colours, a board), so it can adapt.
      args: { ...params, features: PLUGIN_TASK_SOURCE_FEATURES }
    })
  } catch (error) {
    throw new PluginTaskSourceError(cleanIpcError(error))
  }
}

function acceptResult<T>(
  name: string,
  parsed: { ok: true; value: T } | { ok: false; error: string }
): T {
  if (!parsed.ok) {
    throw new PluginTaskSourceError(`The plugin sent an invalid ${name} result (${parsed.error})`)
  }
  return parsed.value
}

/** Electron prefixes IPC rejections with the channel; the plugin's own message is the useful part. */
function cleanIpcError(error: unknown): string {
  const message = errorMessage(error)
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
}
