// Overhedge: the native chat pane's whole header row (upstream hand-off, resume in CLI, split and
// settings, with our account pill, Remote Control and Send to chat) at a wide and a narrow pane
// width, to judge button size and spacing. Synthetic workspace, chat and account only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AppState } from '@/store/types'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { NativeChatPaneHeader } from '../../native-chat/pane/actions/NativeChatPaneHeader'
import {
  makeGroup,
  makeRepo,
  makeUnifiedTab,
  makeWorktree
} from '../../worktree-jump/worktree-jump-palette-test-fixtures'
import { resetClaudeChatAccountClientForTests } from '../chat-account/claude-chat-account-client'
import { resetRemoteControlClientForTests } from '../remote-control/remote-control-client'
import { resetSendToChatStoreForTests } from '../send-to-chat/send-to-chat-store'
import { stubOverhedgeRuntime, waitForElement } from '../fixture-support/overhedge-fixture-runtime'

const WT = 'wt-header'
const SESSION = '11111111-2222-4333-8444-555555555555'
const WORK = {
  id: 'aaaa1111-0000-4000-8000-000000000001',
  label: 'work@example.com',
  shortId: 'aaaa1111'
}
const chatTab: Tab = {
  ...makeUnifiedTab('tab-chat', WT, SESSION, 'maestro-api'),
  contentType: 'agent-session',
  agentSessionAgent: 'claude'
}

const store: Partial<AppState> = {
  repos: [makeRepo()],
  worktreesByRepo: {
    'repo-1': [makeWorktree(WT, 'overhedge-api', { path: '/work/overhedge-api' })]
  },
  activeWorktreeId: WT,
  unifiedTabsByWorktree: { [WT]: [chatTab] },
  groupsByWorktree: { [WT]: [makeGroup(WT, [chatTab.id])] },
  activeGroupIdByWorktree: { [WT]: `group-${WT}` }
}

function setup(): void {
  resetClaudeChatAccountClientForTests()
  resetRemoteControlClientForTests()
  resetSendToChatStoreForTests(true)
  stubOverhedgeRuntime({
    'accounts.claudeChatAccounts': () => ({
      accounts: [WORK],
      chats: [{ chatId: SESSION, accountId: WORK.id, source: 'pin' }],
      canChange: true
    }),
    'agentSession.remoteControl': () => ({ state: 'on', name: 'maestro-api' })
  })
}

/** The pane: the header over a strip of transcript, as NativeChatStructuredSession lays it out. */
function Pane(): React.JSX.Element {
  const light = useAppStoreKey('settings', (settings) => settings?.theme === 'light')
  return (
    <div
      className="relative h-28 overflow-hidden rounded-md border border-border bg-(--chat-canvas) [container-type:size]"
      data-pane-title-surface={light ? 'light' : 'dark'}
    >
      <NativeChatPaneHeader
        tabId={chatTab.id}
        worktreeId={WT}
        groupId={`group-${WT}`}
        nativeChat={{ sessionId: SESSION, agent: 'claude' }}
        focused
        colorScheme={light ? 'light' : 'dark'}
        handOff={{ open: () => {}, disabled: false }}
      />
      <div className="px-3 pt-[calc(var(--orca-pane-title-height)+8px)] text-sm text-muted-foreground">
        The transcript starts below the header.
      </div>
    </div>
  )
}

function header(width: number) {
  return defineFixture({
    width,
    store,
    setup,
    render: () => <Pane />,
    interact: async (frame) => {
      await waitForElement(frame, '[data-overhedge-remote-control]')
      await waitForElement(frame, '[data-overhedge-account-pill]')
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  })
}

/** A wide pane: every control, the Remote Control dot on. */
export const wide = header(720)
/** A realistic desktop pane and a full-width one on a large display (frames stop at 1280px). */
export const desktop1000 = header(1000)
export const desktop1240 = header(1240)
/** A narrow pane: the row must still fit. */
export const narrow = header(300)
/** A very narrow pane (a three-way split on a laptop). */
export const tiny = header(240)
