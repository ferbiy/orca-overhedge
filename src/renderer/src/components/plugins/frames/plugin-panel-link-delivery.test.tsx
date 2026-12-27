// @vitest-environment happy-dom
import React, { useRef } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PLUGIN_FRAME_TRANSPORT_GLOBAL } from '../../../../../shared/plugins/frames/plugin-frame-guest'
import { buildPluginGuestShellHtml } from '../../../../../shared/plugins/frames/plugin-panel-shell'
import { deliverLinkToPluginPanel } from './plugin-panel-link-delivery'
import { usePluginFrameHost } from './use-plugin-frame-host'

const TAB = 'plugin:acme.tasks/tasks'
const link = (id: number) => ({
  url: `https://tasks.example.com/t/${id}`,
  workspaceId: null,
  handlerId: 'task'
})

type FrameApi = { on: (event: string, handler: (payload: unknown) => void) => void }

/** The real frame shell, reached only through what the host sends the guest. */
function startShell(): { orca: FrameApi; receive: (message: unknown) => void } {
  let receive: (message: unknown) => void = () => undefined
  const guest: Record<string, unknown> = {
    addEventListener: () => undefined,
    [PLUGIN_FRAME_TRANSPORT_GLOBAL]: {
      send: () => undefined,
      subscribe: (listener: typeof receive) => void (receive = listener)
    }
  }
  const script = /<script>([\s\S]*?)<\/script>/.exec(buildPluginGuestShellHtml(''))?.[1] ?? ''
  new Function('window', script)(guest)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the shell just defined window.orca with `on`.
  return { orca: guest.orca as FrameApi, receive: (message) => receive(message) }
}

function Panel(props: {
  visible: boolean
  onElement: (element: HTMLElement) => void
  send: (message: unknown) => void
}): React.JSX.Element {
  const frameRef = useRef<HTMLElement | null>(null)
  usePluginFrameHost({
    surface: 'panel',
    frameRef,
    frameKey: `${TAB}:1`,
    sessionToken: null,
    panelTabKey: TAB,
    onUnresponsive: () => undefined,
    visible: props.visible
  })
  return (
    <webview
      ref={(element: HTMLElement | null) => {
        frameRef.current = element
        if (element) {
          Object.assign(element, {
            send: (_channel: string, message: unknown) => props.send(message)
          })
          props.onElement(element)
        }
      }}
    />
  )
}

afterEach(cleanup)

it('gives a panel each link once, however late its frame loads, shows or listens', async () => {
  const shell = startShell()
  const sent: string[] = []
  let element: HTMLElement | null = null
  const panel = (visible: boolean): React.JSX.Element => (
    <Panel
      visible={visible}
      onElement={(next) => void (element = next)}
      send={(message) => {
        sent.push(JSON.stringify(message))
        shell.receive(message)
      }}
    />
  )
  const linksSent = (): number => sent.filter((message) => message.includes('link.opened')).length

  deliverLinkToPluginPanel(TAB, link(1))
  deliverLinkToPluginPanel(TAB, link(2))
  const view = render(panel(true))
  expect(linksSent()).toBe(0)
  act(() => void element?.dispatchEvent(new Event('dom-ready')))
  expect(linksSent()).toBe(1)

  const heard = vi.fn()
  shell.orca.on('link.opened', heard)
  await vi.waitFor(() => expect(heard.mock.calls).toEqual([[link(2)]]))

  deliverLinkToPluginPanel(TAB, link(3))
  view.rerender(panel(false))
  deliverLinkToPluginPanel(TAB, link(4))
  expect(heard.mock.calls).toEqual([[link(2)], [link(3)]])
  view.rerender(panel(true))
  expect(heard.mock.calls).toEqual([[link(2)], [link(3)], [link(4)]])
})
