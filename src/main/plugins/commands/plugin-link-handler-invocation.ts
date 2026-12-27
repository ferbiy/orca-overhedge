import { PLUGIN_LINK_HANDLER_TIMEOUT_MS } from '../../../shared/plugins/contributions/plugin-link-handler-match'
import type { ValidDiscoveredPlugin } from '../discovery/plugin-discovery'
import type { PluginWorkerController } from '../workers/plugin-worker-controller'

/** Runs a link handler's worker command; rejects at `deadline` (epoch ms), worker start included,
 *  because the window then opens the link in a browser and a later answer must not matter. */
export async function invokePluginLinkHandler(
  plugin: ValidDiscoveredPlugin,
  workers: Pick<PluginWorkerController, 'ensure'>,
  commandId: string,
  args: unknown,
  deadline = Date.now() + PLUGIN_LINK_HANDLER_TIMEOUT_MS
): Promise<unknown> {
  const { pluginKey } = plugin
  const late = (): Error => new Error(`plugin ${pluginKey} did not answer ${commandId} in time`)
  const run = async (): Promise<unknown> => {
    const handle = await workers.ensure(plugin)
    if (!handle.commands.includes(commandId)) {
      throw new Error(`plugin ${pluginKey} registered no handler for ${commandId}`)
    }
    const remainingMs = deadline - Date.now()
    if (remainingMs <= 0) {
      throw late()
    }
    return handle.invokeCommand(commandId, args, remainingMs)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(late()), Math.max(0, deadline - Date.now()))
  })
  return Promise.race([run(), expired]).finally(() => clearTimeout(timer))
}
