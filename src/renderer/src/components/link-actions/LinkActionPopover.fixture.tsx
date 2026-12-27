import { buildHttpLinkActions } from '@/lib/browser/navigation/http-link-destinations'
import { withPluginLinkActions } from '@/lib/browser/navigation/plugin-link-handlers'
import { usePluginPanelsStore } from '@/store/plugins/catalog/plugin-contribution-catalog'
import type { PluginHostListEntry } from '../../../../shared/plugins/plugin-list-entry'
import { defineFixture, type ComponentFixture } from '../../component-fixtures/component-fixture'
import { LinkActionPopover } from './LinkActionPopover'

const URL = 'https://tasks.example.com/9001/t/DEV-42'

function plugin(name: string, opensByDefault: boolean): PluginHostListEntry {
  return {
    pluginKey: `acme.${name.toLowerCase().replaceAll(' ', '-')}`,
    consentFingerprint: null,
    name,
    version: '1.0.0',
    publisher: 'acme',
    status: 'running',
    needsReconsent: false,
    isDev: false,
    official: false,
    bundled: false,
    capabilities: [],
    panels: [],
    commands: [],
    hasWorker: true,
    restarts: 0,
    linkHandlers: [
      { id: 'task', title: name, match: ['https://tasks.example.com/*/t/*'], opensByDefault }
    ]
  }
}

function Menu(): React.JSX.Element {
  const actions = withPluginLinkActions(
    buildHttpLinkActions({ primary: 'system', alternate: 'orca' }, () => undefined),
    { url: URL, worktreeId: 'fixture', openInBrowser: () => undefined }
  )
  return (
    <div className="h-56">
      <LinkActionPopover
        request={{
          anchorX: 24,
          anchorY: 210,
          destination: URL,
          kind: 'url',
          restoreFocus: () => undefined,
          ...actions
        }}
        onClose={() => undefined}
      />
    </div>
  )
}

function menu(plugins: PluginHostListEntry[]): ComponentFixture {
  return defineFixture({
    width: 380,
    setup: () => {
      Object.defineProperty(navigator, 'userAgent', { value: 'Macintosh', configurable: true })
      usePluginPanelsStore.setState({ plugins, fetchStatus: 'ready' })
    },
    render: () => <Menu />
  })
}

export const pluginOpensByDefault = menu([plugin('Acme Tasks', true)])
export const pluginNotDefault = menu([plugin('Acme Tasks', false)])
export const severalPlugins = menu([plugin('Acme Tasks', true), plugin('Sprint Board', true)])
