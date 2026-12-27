import { BrowserWindow } from 'electron'
import type { PluginService } from '../../plugins/plugin-service'
import type { Store } from '../../persistence/loading-store/store'
import { setMainPluginLanguagePacks, setMainUiLanguage } from '../../i18n/main-i18n'
import { isUsablePluginLanguagePack } from '../../../shared/plugins/languages/plugin-language-pack-usability'
import type { PluginChangeEvent } from '../../../shared/plugins/events/plugin-change-event'
import { onPluginLinkDefaultChanged } from '../../plugins/contributions/plugin-link-handler-listing'
import { rebuildAppMenu } from '../../menu/register-app-menu'
import { rebuildSystemTrayMenu } from '../../tray/system-tray'

function notifyWindows(event: PluginChangeEvent): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('plugins:changed', event)
    }
  }
}

export function bindDesktopPluginNotices(pluginService: PluginService, store: Store): void {
  pluginService.onChanged((event) => {
    if (
      event.contentPacksChanged &&
      setMainPluginLanguagePacks(
        pluginService.contentPacks.languagePacks.list().filter(isUsablePluginLanguagePack)
      )
    ) {
      void setMainUiLanguage(store.getSettings().uiLanguage).then(() => {
        rebuildAppMenu()
        rebuildSystemTrayMenu()
      })
    }
    notifyWindows(event)
  })
  onPluginLinkDefaultChanged(pluginService, () => notifyWindows({ contentPacksChanged: false }))
}
