// Overhedge: the fork's Cmd+J entries ("Send to chat…", "Move Claude chats to account…") in the
// palette, with a Claude chat active. Synthetic workspace only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AppState } from '@/store/types'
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

function entries(query: string) {
  return defineFixture({
    width: 900,
    store,
    setup: () => resetSendToChatStoreForTests(true),
    render: () => <WorktreeJumpPalette />,
    interact: async (frame) => {
      const input = await waitForElement<HTMLInputElement>(frame.ownerDocument, '[cmdk-input]')
      await typeInto(input, query)
    }
  })
}

export const sendToChat = entries('send to chat')
export const moveChats = entries('move claude chats')
