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
import { nextFrames, typeInto, waitForElement } from '../fixture-support/overhedge-fixture-runtime'

const WT = 'wt-api'
const chat: Tab = {
  ...makeUnifiedTab('tab-chat', WT, '11111111-2222-4333-8444-555555555555', 'maestro-api'),
  contentType: 'agent-session',
  agentSessionAgent: 'claude'
}

// Why: typing starts the palette's task-source search (600 ms debounce). In the fixture page every
// source used to fail, adding "Some task sources could not be searched" whenever the screenshot came
// after the search, so the shot depended on timing. Here no source can fail: GitHub and GitLab are
// skipped (preflight: their CLIs are not installed), Linear and Jira answer "not connected"; and
// interact waits until the search has settled, so the shot is always its final, empty state.
const store: Partial<AppState> = {
  activeModal: 'worktree-palette',
  repos: [makeRepo()],
  worktreesByRepo: {
    'repo-1': [makeWorktree(WT, 'overhedge-api', { path: '/work/overhedge-api' })]
  },
  activeWorktreeId: WT,
  unifiedTabsByWorktree: { [WT]: [chat] },
  groupsByWorktree: { [WT]: [makeGroup(WT, [chat.id])] },
  activeGroupIdByWorktree: { [WT]: `group-${WT}` },
  preflightStatus: {
    git: { installed: true },
    gh: { installed: false, authenticated: false },
    glab: { installed: false, authenticated: false }
  },
  preflightStatusChecked: true
}

/** The search's debounce (600 ms) and its loading timer (800 ms), with room to spare. */
const TASK_SEARCH_SETTLED_MS = 1500

let bridge: Pick<Window['api'], 'linear' | 'jira'> | null = null

function isThisFixtureMounted(): boolean {
  return (
    useAppStore.getState().unifiedTabsByWorktree[WT]?.some((tab) => tab.id === chat.id) ?? false
  )
}

/** Linear and Jira say "not connected" while this fixture is in the store; otherwise the bridge
 *  answers as before (the fixture page is reused across fixtures). */
function stubAccountTaskSources(): void {
  bridge ??= { linear: window.api.linear, jira: window.api.jira }
  const { linear, jira } = bridge
  const notConnected = { connected: false, viewer: null }
  Reflect.set(window.api, 'linear', {
    ...linear,
    status: async () => (isThisFixtureMounted() ? notConnected : linear.status())
  })
  Reflect.set(window.api, 'jira', {
    ...jira,
    status: async () => (isThisFixtureMounted() ? notConnected : jira.status())
  })
}

function entries(query: string) {
  return defineFixture({
    width: 900,
    store,
    setup: () => {
      resetSendToChatStoreForTests(true)
      stubAccountTaskSources()
    },
    render: () => <WorktreeJumpPalette />,
    interact: async (frame) => {
      const input = await waitForElement<HTMLInputElement>(frame.ownerDocument, '[cmdk-input]')
      await typeInto(input, query)
      await new Promise((resolve) => setTimeout(resolve, TASK_SEARCH_SETTLED_MS))
      await nextFrames()
    }
  })
}

export const sendToChat = entries('send to chat')
export const moveChats = entries('move claude chats')
