import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LinkActionRequest } from '@/components/link-actions/link-action-request'
import type * as HttpLinkRouting from './http-link-routing'
import type { PluginHostListEntry } from '#shared/plugins/plugin-list-entry'

const { openHttpLink, toastError, invokeCommand } = vi.hoisted(() => ({
  openHttpLink: vi.fn(),
  toastError: vi.fn(),
  invokeCommand: vi.fn()
}))
vi.mock('./http-link-routing', async (original) => ({
  ...(await original<typeof HttpLinkRouting>()),
  // The person chose that holding Shift opens the other browser.
  httpLinkModifierInverts: () => true,
  openHttpLink
}))
vi.mock('sonner', () => ({ toast: { error: toastError } }))

const { handleNativeChatWebLink } =
  await import('@/components/native-chat/links/actions/native-chat-web-link-actions')
const { usePluginPanelsStore } = await import('@/store/plugins/catalog/plugin-contribution-catalog')

const { useAppStore } = await import('@/store/index')
const { receivePluginPanelLinks } =
  await import('@/components/plugins/frames/plugin-panel-link-delivery')

const URL_IN_CHAT = 'https://tasks.example.com/t/42'

function plugin(
  name: string,
  opensByDefault: boolean,
  overrides: Partial<PluginHostListEntry> = {}
): PluginHostListEntry {
  return {
    pluginKey: `acme.${name}`,
    consentFingerprint: null,
    name,
    version: '1.0.0',
    publisher: 'acme',
    status: 'idle',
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
      { id: 'task', title: name, match: ['https://tasks.example.com/t/*'], opensByDefault }
    ],
    ...overrides
  }
}

function click(modifiers: { metaKey?: boolean; shiftKey?: boolean } = {}, url = URL_IN_CHAT) {
  const request = vi.fn<(request: LinkActionRequest) => void>()
  handleNativeChatWebLink(
    {
      altKey: false,
      ctrlKey: Boolean(modifiers.metaKey),
      metaKey: Boolean(modifiers.metaKey),
      shiftKey: Boolean(modifiers.shiftKey),
      clientX: 0,
      clientY: 0,
      button: 0,
      detail: 1,
      preventDefault: () => undefined
    },
    url,
    {
      worktreeId: 'wt-1',
      sourceOwner: { kind: 'local' },
      destinations: { primary: 'system', alternate: 'orca' },
      actionsEnabled: true,
      pluginLinks: true,
      restoreFocus: () => undefined,
      request
    }
  )
  return request.mock.calls[0]?.[0]
}

function browserOpened(): string[] {
  return openHttpLink.mock.calls.map(([, options]) =>
    options.forceSystemBrowser ? 'system' : options.forceInApp ? 'orca' : 'unrouted'
  )
}

beforeEach(() => {
  vi.stubGlobal('window', { api: { plugins: { invokeCommand } } })
  invokeCommand.mockReset().mockResolvedValue({ opened: true })
  openHttpLink.mockReset()
  toastError.mockReset()
})

describe('a link one plugin opens by default', () => {
  beforeEach(() => usePluginPanelsStore.setState({ plugins: [plugin('Tasks', true)] }))

  it('goes to the plugin on Cmd/Ctrl+click and to no browser', async () => {
    click({ metaKey: true })
    expect(invokeCommand).toHaveBeenCalledWith({
      pluginKey: 'acme.Tasks',
      commandId: 'linkHandler.task',
      args: { url: URL_IN_CHAT, workspaceId: null },
      timeoutMs: 3_000
    })
    await vi.waitFor(() => expect(invokeCommand).toHaveBeenCalledTimes(1))
    expect(browserOpened()).toEqual([])
    expect(toastError).not.toHaveBeenCalled()
  })

  it('hands the link to the panel it reveals', async () => {
    const panelTabKey = 'plugin:acme.Tasks/tasks'
    useAppStore.setState({ activeView: 'terminal', activeWorktreeId: 'wt-1' })
    usePluginPanelsStore.setState({
      plugins: [
        plugin('Tasks', true, {
          linkHandlers: [
            {
              id: 'task',
              title: 'Tasks',
              match: ['https://tasks.example.com/t/*'],
              panelTabKey,
              opensByDefault: true
            }
          ]
        })
      ]
    })
    click({ metaKey: true })
    await vi.waitFor(() => expect(useAppStore.getState().rightSidebarOpen).toBe(true))
    const received = vi.fn()
    receivePluginPanelLinks(panelTabKey, received)()
    expect(received.mock.calls).toEqual([
      [{ url: URL_IN_CHAT, workspaceId: null, handlerId: 'task' }]
    ])
  })

  it('keeps Shift+Cmd/Ctrl+click on Orca Browser', () => {
    click({ metaKey: true, shiftKey: true })
    expect(browserOpened()).toEqual(['orca'])
    expect(invokeCommand).not.toHaveBeenCalled()
  })

  it('takes the direct-click row and leaves System Browser a row without a shortcut', () => {
    const menu = click()
    expect(menu?.primary.label).toBe('Tasks')
    expect(menu?.alternate?.label).toBe('Orca Browser')
    expect(menu?.secondaryActions?.map((action) => action.label)).toEqual(['System Browser'])
  })

  it.each([
    ['declines', () => Promise.resolve({ opened: false })],
    ['fails', () => Promise.reject(new Error('worker crashed'))]
  ])('opens System Browser once the plugin %s, but not from its menu row', async (_name, reply) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    invokeCommand.mockImplementation(reply)
    click({ metaKey: true })
    await vi.waitFor(() => expect(browserOpened()).toEqual(['system']))
    expect(toastError).toHaveBeenCalledTimes(1)

    await click()?.primary.run()
    expect(browserOpened()).toEqual(['system'])
    expect(toastError).toHaveBeenCalledTimes(2)
  })

  it('leaves links it does not match alone', () => {
    click({ metaKey: true }, 'https://tasks.example.com/settings')
    expect(browserOpened()).toEqual(['system'])
    expect(invokeCommand).not.toHaveBeenCalled()
  })
})

describe('a link no single plugin opens by default', () => {
  it.each([
    ['the setting is off', [plugin('Tasks', false)], ['Tasks']],
    ['two plugins open it', [plugin('Tasks', true), plugin('Board', true)], ['Tasks', 'Board']],
    ['the plugin is disabled', [plugin('Tasks', true, { status: 'disabled' })], undefined]
  ])('stays with System Browser when %s', (_name, plugins, rows) => {
    usePluginPanelsStore.setState({ plugins })
    click({ metaKey: true })
    expect(browserOpened()).toEqual(['system'])
    expect(invokeCommand).not.toHaveBeenCalled()

    const menu = click()
    expect(menu?.primary.label).toBe('System Browser')
    expect(menu?.alternate?.label).toBe('Orca Browser')
    expect(menu?.secondaryActions?.map((action) => action.label)).toEqual(rows)
  })
})
