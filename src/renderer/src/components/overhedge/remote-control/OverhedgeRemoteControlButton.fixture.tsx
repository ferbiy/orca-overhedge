// Overhedge: the chat header's Remote Control button in each state, popover open, and its `⋯` menu
// entry, against stand-in `agentSession.remoteControl` answers. Synthetic link and account only.
import { MoreHorizontal } from 'lucide-react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { OverhedgeRemoteControlAnswer } from '../../../../../shared/rpc-contract/overhedge-remote-control-params'
import { OverhedgeRemoteControlButton } from './OverhedgeRemoteControlButton'
import { OverhedgeRemoteControlMenuItem } from './OverhedgeRemoteControlMenuItem'
import { resetRemoteControlClientForTests } from './remote-control-client'
import {
  nextFrames,
  pressTrigger,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const CHAT = 'fixture-rc-chat'
const ACCOUNT = 'work@example.com'

function stub(answer: OverhedgeRemoteControlAnswer | { error: string }): () => void {
  return () => {
    resetRemoteControlClientForTests()
    stubOverhedgeRuntime({ 'agentSession.remoteControl': () => answer })
  }
}

function Header(): React.JSX.Element {
  return (
    <div
      data-active-pane=""
      className="pane-title-bar flex h-7 items-center justify-end gap-1 rounded-md border border-border bg-background px-2"
    >
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">maestro-api</span>
      <OverhedgeRemoteControlButton
        target={{ kind: 'local' }}
        chatId={CHAT}
        chatTitle="maestro-api"
      />
    </div>
  )
}

const openPopover = async (frame: HTMLElement): Promise<void> => {
  await pressTrigger(await waitForElement(frame, '[data-overhedge-remote-control]'))
  await waitForElement(frame.ownerDocument, '[role="dialog"]')
  // The status read on open and the QR image.
  await new Promise((resolve) => setTimeout(resolve, 300))
  await nextFrames()
}

function state(answer: OverhedgeRemoteControlAnswer | { error: string }, width = 360) {
  return defineFixture({
    width,
    setup: stub(answer),
    render: () => <Header />,
    interact: openPopover
  })
}

export const off = state({ state: 'off', account: ACCOUNT })
export const starting = state({
  state: 'starting',
  pending: 'on',
  name: 'maestro-api',
  account: ACCOUNT
})
export const onWithQr = state({
  state: 'on',
  name: 'maestro-api',
  url: 'https://claude.ai/code/session_01FixtureExampleLinkOnly',
  account: ACCOUNT
})
export const onNoLink = state({ state: 'on', name: 'maestro-api', account: ACCOUNT })
export const error = state({
  state: 'error',
  error: 'Claude did not register Remote Control within 20 seconds.',
  name: 'maestro-api',
  account: ACCOUNT
})
export const noChild = state({ state: 'no-child' })
export const unreachable = state({ error: 'timeout' })

/** The button closed, Remote Control on: the green dot. */
export const buttonOnClosed = defineFixture({
  width: 360,
  setup: stub({ state: 'on', name: 'maestro-api' }),
  render: () => <Header />,
  interact: async (frame) => {
    await waitForElement(frame, '[data-overhedge-remote-control]')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
})

/** The chat's `⋯` menu with the Remote Control entry (shown where the header button is mounted). */
export const paneMenuItem = defineFixture({
  width: 360,
  setup: stub({ state: 'off' }),
  render: () => (
    <div className="flex flex-col gap-2">
      <Header />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="pane-title" size="icon-xs" aria-label="More" data-fixture-more="">
            <MoreHorizontal className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <div className="px-2 py-1 text-xs text-muted-foreground">Split right</div>
          <OverhedgeRemoteControlMenuItem sessionId={CHAT} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  ),
  interact: async (frame) => {
    await waitForElement(frame, '[data-overhedge-remote-control]')
    await pressTrigger(await waitForElement(frame, '[data-fixture-more]'))
    await waitForElement(frame.ownerDocument, '[role="menu"]')
  }
})
