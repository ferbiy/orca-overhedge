// Overhedge: the "Move Claude chats to account" dialog: the tree of chats by workspace (a
// coordinator with workers, a terminal), the preview column for the picked account, the footer.
// Stand-in `accounts.migrateClaudeChats` dry runs; synthetic chats and accounts only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type {
  ClaudeMigrationPlanAccount,
  ClaudeMigrationPlanRow,
  MigrateClaudeChatsParams
} from '../../../../../shared/claude-accounts/claude-chat-migration-plan'
import { OverhedgeMoveChatsDialogHost } from './OverhedgeMoveChatsDialog'
import { closeOverhedgeMoveChatsDialog, openOverhedgeMoveChatsDialog } from './move-chats-open'
import {
  nextFrames,
  stubOverhedgeRuntime,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const WORK = { id: 'aaaa1111-0000-4000-8000-000000000001', label: 'work@example.com' }
const TEAM = { id: 'bbbb2222-0000-4000-8000-000000000002', label: 'team@example.com' }
const HOST_DEFAULT: ClaudeMigrationPlanAccount = {
  accountId: null,
  label: 'Follow host default'
}

type Seed = Omit<ClaudeMigrationPlanRow, 'to' | 'restart' | 'included' | 'status'>

const SEEDS: Seed[] = [
  {
    chatId: 'coord',
    title: 'maestro-api',
    role: 'coordinator',
    kind: 'chat',
    workspaceId: 'wt-api',
    workspaceName: 'overhedge-api',
    from: { accountId: WORK.id, label: WORK.label, source: 'pin' }
  },
  {
    chatId: 'worker-1',
    title: 'tests runner',
    role: 'worker',
    kind: 'chat',
    coordinatorId: 'coord',
    workspaceId: 'wt-api',
    workspaceName: 'overhedge-api',
    followsCoordinator: true,
    from: { accountId: WORK.id, label: WORK.label, source: 'coordinator' }
  },
  {
    chatId: 'worker-2',
    orcaTitle: 'Refactor the auth middleware and split it into smaller modules',
    role: 'worker',
    kind: 'chat',
    coordinatorId: 'coord',
    workspaceId: 'wt-api',
    workspaceName: 'overhedge-api',
    from: { accountId: TEAM.id, label: TEAM.label, source: 'pin' }
  },
  {
    chatId: 'terminal:pane-1',
    title: 'paper',
    role: 'chat',
    kind: 'terminal',
    workspaceId: 'wt-notes',
    workspaceName: 'notes',
    from: { accountId: null, label: 'System default', source: 'unknown' }
  },
  {
    chatId: 'solo',
    title: 'docs writer',
    role: 'chat',
    kind: 'chat',
    workspaceId: 'wt-notes',
    workspaceName: 'notes',
    from: { accountId: TEAM.id, label: TEAM.label, source: 'global' }
  }
]

function plan(params: MigrateClaudeChatsParams): ClaudeMigrationPlanRow[] {
  const to: ClaudeMigrationPlanAccount = params.to
    ? {
        accountId: params.to,
        label: params.to === WORK.id ? WORK.label : TEAM.label
      }
    : HOST_DEFAULT
  return SEEDS.map((seed) => {
    const unchanged = to.accountId !== null && seed.from.accountId === to.accountId
    return {
      ...seed,
      to,
      included: true,
      status: unchanged ? 'unchanged' : 'ready',
      restart: unchanged ? 'none' : seed.kind === 'terminal' ? 'manual' : 'auto',
      ...(seed.kind === 'terminal' && !unchanged
        ? { manualCommand: 'orca account migrate --to team@example.com --restart' }
        : {})
    }
  })
}

function setup(): void {
  closeOverhedgeMoveChatsDialog()
  stubOverhedgeRuntime({
    'accounts.migrateClaudeChats': (params) => {
      const to =
        params !== null &&
        typeof params === 'object' &&
        'to' in params &&
        typeof params.to === 'string'
          ? params.to
          : undefined
      return {
        ok: true,
        lines: [],
        moved: [],
        plan: plan(to ? { to } : {}),
        accounts: [
          { ...WORK, selected: false },
          { ...TEAM, selected: true }
        ]
      }
    }
  })
  openOverhedgeMoveChatsDialog({ target: { kind: 'local' }, workspaceIds: ['wt-api', 'wt-notes'] })
}

/** Just opened: no account picked yet, every chat listed by workspace. */
export const opened = defineFixture({
  width: 760,
  setup,
  render: () => <OverhedgeMoveChatsDialogHost />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, '[role="radio"]')
    await nextFrames()
  }
})

/** An account picked: the preview column says what each chat will do. */
export const preview = defineFixture({
  width: 760,
  setup,
  render: () => <OverhedgeMoveChatsDialogHost />,
  interact: async (frame) => {
    const doc = frame.ownerDocument
    await waitForElement(doc, '[role="radio"]')
    const team = [...doc.querySelectorAll<HTMLElement>('[role="radio"]')].find(
      (radio) => radio.getAttribute('value') === TEAM.id
    )
    team?.click()
    await new Promise((resolve) => setTimeout(resolve, 500))
    await nextFrames()
  }
})
