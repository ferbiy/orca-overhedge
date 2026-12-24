import type { PluginHostListEntry } from '../../../shared/plugins/plugin-list-entry'
import { pluginPanelTabKey } from '../../../shared/plugins/frames/plugin-tab-key'
import {
  isInvalidDiscoveredPlugin,
  type ValidDiscoveredPlugin
} from '../discovery/plugin-discovery'
import { readPluginDeclaredSettings } from '../storage/plugin-declared-settings'
import type { PluginService } from '../plugin-service'

/** A plugin's link handlers with their "open by default" setting resolved, so a window can build
 *  the link menu and route a click without asking main. */
export function listPluginLinkHandlers(
  plugin: ValidDiscoveredPlugin,
  userDataPath: string
): Pick<PluginHostListEntry, 'linkHandlers'> {
  const { linkHandlers } = plugin.manifest.contributes
  if (linkHandlers.length === 0) {
    return {}
  }
  const values = linkHandlers.some((handler) => handler.defaultSetting)
    ? readPluginDeclaredSettings(
        { findValidPlugin: () => plugin, userDataPath, dataChanged: () => undefined },
        plugin.pluginKey
      )?.values
    : undefined
  return {
    linkHandlers: linkHandlers.map((handler) => ({
      id: handler.id,
      title: handler.title,
      match: handler.match,
      ...(handler.panel ? { panelTabKey: pluginPanelTabKey(plugin.pluginKey, handler.panel) } : {}),
      opensByDefault: Boolean(handler.defaultSetting && values?.[handler.defaultSetting] === true)
    }))
  }
}

/** Calls back when a link handler's "open by default" setting changes, from Settings or the worker. */
export function onPluginLinkDefaultChanged(
  service: Pick<PluginService, 'panelBridge' | 'getDiscovered'>,
  changed: () => void
): void {
  service.panelBridge.onSettingChanged((pluginKey, key) => {
    const routesLinks = service
      .getDiscovered()
      .some(
        (plugin) =>
          !isInvalidDiscoveredPlugin(plugin) &&
          plugin.pluginKey === pluginKey &&
          plugin.manifest.contributes.linkHandlers.some((handler) => handler.defaultSetting === key)
      )
    if (routesLinks) {
      changed()
    }
  })
}
