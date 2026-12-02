// Overhedge: the fork's Cmd+J entries ("Send to chat…", "Move Claude chats to account…") in the
// palette, with a Claude chat active. Synthetic workspace only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AppState } from '@/store/types'
import { useAppStore } from '@/store/index'
import WorktreeJumpPalette from '../../worktree-jump/WorktreeJumpPalette'
import {
  makeGroup,
  makeRepo,
  makeUnifiedTab,
  makeWorktree
} from '../../worktree-jump/worktree-jump-palette-test-fixtures'
import { resetSendToChatStoreForTests } from '../send-to-chat/send-to-chat-store'
import { typeInto, waitForElement } from '../fixture-support/overhedge-fixture-runtime'

const WT = 'wt-api'
const chat: Tab = {
  ...makeUnifiedTab('tab-chat', WT, '11111111-2222-4333-8444-555555555555', 'maestro-api'),
  contentType: 'agent-session',
  agentSessionAgent: 'claude'
}

const store: Partial<AppState> = {
  activeModal: 'worktree-palette',
  repos: [makeRepo()],
  worktreesByRepo: {
    'repo-1': [makeWorktree(WT, 'overhedge-api', { path: '/work/overhedge-api' })]
  },
  activeWorktreeId: WT,
  unifiedTabsByWorktree: { [WT]: [chat] },
  groupsByWorktree: { [WT]: [makeGroup(WT, [chat.id])] },
  activeGroupIdByWorktree: { [WT]: `group-${WT}` }
}

// Why: typing starts the palette's task-source search 600 ms later; the fixture has no task
// sources, so the search failed and added "Some task sources could not be searched" whenever the
// shot came after it. With no visible task providers no request is made and that row never shows.
// Held by a subscription, not set once: settings can be written again after setup (seen on the
// gate host); it ends when the next fixture replaces the store (this workspace is gone).
function hideTaskProvidersWhileMounted(): void {
  const enforce = (state: AppState): boolean => {
    if (!state.unifiedTabsByWorktree[WT]?.some((tab) => tab.id === chat.id)) {
      return false
    }
    if (state.settings && state.settings.visibleTaskProviders.length > 0) {
      useAppStore.setState({ settings: { ...state.settings, visibleTaskProviders: [] } })
    }
    return true
  }
  enforce(useAppStore.getState())
  const unsubscribe = useAppStore.subscribe((state) => {
    if (!enforce(state)) {
      unsubscribe()
    }
  })
}

function entries(query: string) {
  return defineFixture({
    width: 900,
    store,
    setup: () => {
      resetSendToChatStoreForTests(true)
      hideTaskProvidersWhileMounted()
    },
    render: () => <WorktreeJumpPalette />,
    interact: async (frame) => {
      const input = await waitForElement<HTMLInputElement>(frame.ownerDocument, '[cmdk-input]')
      await typeInto(input, query)
    }
  })
}

export const sendToChat = entries('send to chat')
export const moveChats = entries('move claude chats')
