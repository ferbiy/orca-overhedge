// Overhedge: the chat header's Account pill and the usage-limit row's "Move this chat to" menu,
// against stand-in `accounts.claudeChatAccounts` answers. Synthetic accounts only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { ClaudeSwitcherMenu } from '@/components/status-bar/accounts/ClaudeSwitcherMenu'
import type { ClaudeChatAccountsChat } from '../../../../../shared/claude-accounts/claude-chat-accounts-view'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { OverhedgeAccountPill } from './OverhedgeAccountPill'
import { overhedgeLimitAccount } from './OverhedgeLimitAccountMenu'
import { resetClaudeChatAccountClientForTests } from './claude-chat-account-client'
import { resetAccountRulesClientForTests } from './claude-account-rules-client'
import type { AccountRulesView } from '../../../../../shared/claude-accounts/claude-account-rules'
import {
  pressTrigger,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const LOCAL: RuntimeClientTarget = { kind: 'local' }
const CHAT = 'fixture-chat-1'
const WORK = {
  id: 'aaaa1111-0000-4000-8000-000000000001',
  label: 'work@example.com',
  shortId: 'aaaa1111'
}
const TEAM = {
  id: 'bbbb2222-0000-4000-8000-000000000002',
  label: 'team@example.com',
  shortId: 'bbbb2222'
}
const SIDE = {
  id: 'cccc3333-0000-4000-8000-000000000003',
  label: 'a-very-long-research-account-name@example.com',
  shortId: 'cccc3333'
}

const AT = Date.UTC(2026, 11, 21, 18, 0)

function rulesView(withRules: boolean, canChange: boolean): AccountRulesView {
  return {
    rules: withRules
      ? [
          {
            id: 'rule-1',
            chatId: CHAT,
            trigger: { kind: 'time', at: AT },
            target: { kind: 'account', accountId: TEAM.id },
            createdAt: AT - 3_600_000,
            description: 'at 2026-12-21 18:00 UTC, move to team@example.com',
            nextAt: AT
          },
          {
            id: 'rule-2',
            chatId: CHAT,
            trigger: { kind: 'limit', window: '5h' },
            target: { kind: 'account', accountId: SIDE.id },
            fallbacks: [WORK.id],
            createdAt: AT - 7_200_000,
            description:
              'on a 5-hour limit, move to a-very-long-research-account-name@example.com, then work@example.com'
          },
          {
            id: 'rule-3',
            chatId: 'default',
            trigger: { kind: 'limit', window: 'any' },
            target: { kind: 'next' },
            createdAt: AT - 9_000_000,
            description: 'Every chat: on a usage limit, move to the next account'
          }
        ]
      : [],
    settings: { allowedAccounts: [], mail: 'coordinators', followLimits: 'auto', notify: true },
    events: withRules
      ? [
          {
            id: 'event-1',
            at: AT - 1_800_000,
            chatId: CHAT,
            from: WORK.id,
            to: TEAM.id,
            trigger: 'limit',
            reason: 'work@example.com hit its 5-hour limit',
            ok: true
          }
        ]
      : [],
    accounts: [WORK, TEAM, SIDE].map(({ id, label }) => ({ id, label })),
    canChange
  }
}

function stub(
  chat: Omit<ClaudeChatAccountsChat, 'chatId'>,
  canChange = true,
  rules?: 'none' | 'some'
): () => void {
  return () => {
    resetClaudeChatAccountClientForTests()
    resetAccountRulesClientForTests()
    stubOverhedgeRuntime({
      'accounts.claudeChatAccounts': () => ({
        accounts: [WORK, TEAM, SIDE],
        chats: [{ chatId: CHAT, ...chat }],
        canChange
      }),
      'accounts.claudeAccountRules': () =>
        rules ? rulesView(rules === 'some', canChange) : { error: 'method_not_found' }
    })
  }
}

function Header(): React.JSX.Element {
  return (
    <div
      data-active-pane=""
      className="pane-title-bar flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2"
    >
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">maestro-api</span>
      <OverhedgeAccountPill target={LOCAL} chatId={CHAT} />
    </div>
  )
}

const openPill = async (frame: HTMLElement): Promise<void> => {
  await pressTrigger(await waitForElement(frame, '[data-overhedge-account-pill]'))
  await waitForElement(frame.ownerDocument, '[role="menu"]')
}

/** Pinned to a managed account: the pill shows its short name and a pin. */
export const pinnedClosed = defineFixture({
  width: 360,
  setup: stub({ accountId: WORK.id, source: 'pin', runningAccountId: WORK.id }),
  render: () => <Header />,
  interact: async (frame) => {
    await waitForElement(frame, '[data-overhedge-account-pill]')
  }
})

/** Following the host default, with a long account name (truncation). */
export const followsHostLongName = defineFixture({
  width: 360,
  setup: stub({ accountId: SIDE.id, source: 'global' }),
  render: () => <Header />,
  interact: async (frame) => {
    await waitForElement(frame, '[data-overhedge-account-pill]')
  }
})

/** The pin names a removed account: a warning glyph. */
export const stalePin = defineFixture({
  width: 360,
  setup: stub({ accountId: null, source: 'global', stalePinId: 'gone-account' }),
  render: () => <Header />,
  interact: async (frame) => {
    await waitForElement(frame, '[data-overhedge-account-pill]')
  }
})

/** The menu of a coordinator with workers ("Coordinator and workers" offered). */
export const pinnedOpen = defineFixture({
  width: 420,
  setup: stub({ accountId: WORK.id, source: 'pin', runningAccountId: TEAM.id, workers: 3 }),
  render: () => <Header />,
  interact: openPill
})

/** This client lacks accounts-admin: rows show but cannot be picked. */
export const openReadOnly = defineFixture({
  width: 420,
  setup: stub({ accountId: TEAM.id, source: 'global' }, false),
  render: () => <Header />,
  interact: openPill
})

/** The Rules section: this chat's rules, a host default, the last switch. */
export const openWithRules = defineFixture({
  width: 420,
  setup: stub({ accountId: TEAM.id, source: 'pin', runningAccountId: TEAM.id }, true, 'some'),
  render: () => <Header />,
  interact: openPill
})

/** No rules yet: the hint to ask Claude. */
export const openNoRules = defineFixture({
  width: 420,
  setup: stub({ accountId: WORK.id, source: 'global' }, true, 'none'),
  render: () => <Header />,
  interact: openPill
})

function LimitRow(): React.JSX.Element {
  const upstream = (
    <ClaudeSwitcherMenu
      claude={null}
      iconOnly
      chatAction={{ target: LOCAL, canSwitch: async () => true }}
    />
  )
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3 text-sm">
      <span>Claude hit its usage limit.</span>
      <div className="flex items-center gap-2">
        {overhedgeLimitAccount({
          target: LOCAL,
          sessionId: CHAT,
          agent: 'claude',
          upstream,
          continueUsageLimit: () => {}
        })}
      </div>
    </div>
  )
}

/** The usage-limit row's "Move this chat to ▾", closed. */
export const limitClosed = defineFixture({
  width: 420,
  setup: stub({ accountId: WORK.id, source: 'pin' }),
  render: () => <LimitRow />,
  interact: async (frame) => {
    await waitForElement(frame, '[data-overhedge-limit-move]')
  }
})

/** Open: per-chat rows first, the host-wide switch last. */
export const limitOpen = defineFixture({
  width: 420,
  setup: stub({ accountId: WORK.id, source: 'pin' }),
  render: () => <LimitRow />,
  interact: async (frame) => {
    await pressTrigger(await waitForElement(frame, '[data-overhedge-limit-move]'))
    await waitForElement(frame.ownerDocument, '[role="menu"]')
  }
})
