// Overhedge: a whole native chat pane with the fork's header row (account pill, Remote Control,
// Send to chat) above a reply with decision cards, the "Needs your decision" bar and a stand-in
// composer, to judge both together. Synthetic workspace, chat, account and text only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AppState } from '@/store/types'
import { useAppStore } from '@/store'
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
import { NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS } from '../../native-chat/appearance/native-chat-appearance-style'
import { Bar, DraftBox, Reply, TWO, seed } from './decisions-fixture-parts.test-fixture'
import { OverhedgeDecisionBarColumn } from './OverhedgeDecisionBar'

const WT = 'wt-decisions-pane'
const SESSION = '22222222-3333-4444-8555-666666666666'
const WORK = {
  id: 'bbbb2222-0000-4000-8000-000000000002',
  label: 'work@example.com',
  shortId: 'bbbb2222'
}
const chatTab: Tab = {
  ...makeUnifiedTab('tab-decisions', WT, SESSION, 'maestro-api'),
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

function setup(scopeKey: string): () => void {
  return () => {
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
    seed(scopeKey, '1. Keep 30 days')()
  }
}

function Pane({ scopeKey, height }: { scopeKey: string; height: number }): React.JSX.Element {
  const light = useAppStore((state) => state.settings?.theme === 'light')
  return (
    <div
      className="relative overflow-hidden rounded-md border border-border bg-(--chat-canvas) [container-type:size]"
      style={{ height }}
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
      {/* As NativeChatStructuredSession lays it out: the transcript in its centered column, then the
          dock with the bar and the composer, each in the composer's own column. */}
      <div className="native-chat-appearance flex h-full flex-col pt-(--orca-pane-title-height)">
        <div className="min-h-0 flex-1 overflow-hidden px-3 pt-4 sm:px-4">
          <div className={NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS}>
            <Reply content={TWO} scopeKey={scopeKey} />
          </div>
        </div>
        <OverhedgeDecisionBarColumn>
          <Bar content={TWO} scopeKey={scopeKey} />
        </OverhedgeDecisionBarColumn>
        {/* A copy of NativeChatComposerField's docked wrappers around a stand-in box. */}
        <div data-composer-field="" className="@container/composer-field shrink-0 bg-chat-pane">
          <div className="native-chat-composer-gutter pt-2 pb-4">
            <div className="relative mx-auto w-full max-w-(--chat-content-max-width)">
              <DraftBox scopeKey={scopeKey} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function pane(width: number, height: number, scopeKey: string) {
  return defineFixture({
    width,
    store,
    setup: setup(scopeKey),
    render: () => <Pane scopeKey={scopeKey} height={height} />,
    interact: async (frame) => {
      await waitForElement(frame, '[data-overhedge-remote-control]')
      await waitForElement(frame, '[data-overhedge-account-pill]')
      await waitForElement(frame, '[data-overhedge-decision-bar]')
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  })
}

/** A wide pane: header, two decision cards (one answered), the bar and the draft. */
export const wide = pane(720, 560, 'fixture-decisions-pane-wide')
/** A realistic desktop pane: the column is narrower than the pane, so the transcript, the bar and
 *  the composer must share one centered edge; anything spanning the pane shows. */
export const desktop1000 = pane(1000, 520, 'fixture-decisions-pane-1000')
/** A full-width pane on a large display (the screenshot frame stops at 1280px). */
export const desktop1240 = pane(1240, 520, 'fixture-decisions-pane-1240')
/** A narrow pane: the header's smaller row, full-width pills and the short "1/2" bar. */
export const narrow = pane(320, 780, 'fixture-decisions-pane-narrow')
