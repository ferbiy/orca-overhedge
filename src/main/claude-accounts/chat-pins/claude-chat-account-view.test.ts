import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import { installClaudeChatCoordinatorLookup } from './claude-chat-account-pins'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'
import type { ClaudeChatAccountDeps, ClaudeChatRecordLike } from './claude-chat-account-commands'
import { claudeChatAccountsView, runningClaudeAccountId } from './claude-chat-account-view'

function account(id: string, email: string): ClaudeManagedAccount {
  return {
    id,
    email,
    managedAuthPath: `/profiles/${id}`,
    authMethod: 'subscription-oauth',
    createdAt: 0,
    updatedAt: 0,
    lastAuthenticatedAt: 0
  }
}
const TEAM = account('aaaa1111-team', 'team@example.com')
const PERSONAL = account('bbbb2222-personal', 'me@example.com')

let dir: string | undefined
afterEach(() => {
  installClaudeChatCoordinatorLookup(undefined)
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

function managed(accountId: string): unknown {
  return { recipe: { route: 'managed', accountId, home: `/profiles/${accountId}/home` } }
}
const SYSTEM = { recipe: { route: 'system', home: '/home/u/.claude', configDir: null } }

function depsFor(
  records: ClaudeChatRecordLike[],
  options: {
    selected?: string | null
    accounts?: ClaudeManagedAccount[]
    covered?: string[]
    workers?: Record<string, string[]>
    terminals?: string[]
  } = {}
): ClaudeChatAccountDeps {
  dir = mkdtempSync(join(tmpdir(), 'chat-account-view-'))
  const selected = options.selected === undefined ? TEAM.id : options.selected
  const workers = options.workers ?? {}
  return {
    router: {
      pointerPath: join(dir, 'claude-profiles', 'selected-host'),
      savedAccounts: () => options.accounts ?? [TEAM, PERSONAL],
      selectedProfile: () => (selected ? { accountId: selected } : null),
      coveredBySystemDefault: (id: string) => (options.covered ?? []).includes(id),
      accountHome: (id: string) => `/profiles/${id}/home`,
      systemDefaultHome: () => '/home/u/.claude'
    },
    records: () => records,
    terminals: () =>
      (options.terminals ?? []).map((paneKey) => ({ paneKey, claudeSessionId: null })),
    orchestrationDb: () => ({
      db: {
        prepare: () => ({
          all: (id: unknown) => (workers[String(id)] ?? []).map((worker) => ({ id: worker }))
        })
      }
    })
  }
}

describe('claudeChatAccountsView', () => {
  it('lists the host accounts with labels and short ids', () => {
    const view = claudeChatAccountsView(depsFor([]), [])
    expect(view.accounts).toEqual([
      { id: TEAM.id, label: 'team@example.com', shortId: 'aaaa1111' },
      { id: PERSONAL.id, label: 'me@example.com', shortId: 'bbbb2222' }
    ])
    expect(view.chats).toEqual([])
  })

  it('answers nothing per chat on a host without managed accounts', () => {
    const deps = depsFor([{ sessionId: 'c1', provider: 'claude' }], { accounts: [] })
    expect(claudeChatAccountsView(deps, ['c1'])).toEqual({ accounts: [], chats: [] })
  })

  it('says which account and why: pin, coordinator, global', () => {
    const deps = depsFor([
      { sessionId: 'pinned', provider: 'claude' },
      { sessionId: 'worker', provider: 'claude' },
      { sessionId: 'free', provider: 'claude' }
    ])
    const pins = claudeChatAccountPinsFor(deps.router)
    pins.set('pinned', PERSONAL.id)
    pins.set('coord', PERSONAL.id)
    installClaudeChatCoordinatorLookup((id) => (id === 'worker' ? 'coord' : null))
    const view = claudeChatAccountsView(deps, ['pinned', 'worker', 'free'])
    expect(view.chats).toEqual([
      { chatId: 'pinned', accountId: PERSONAL.id, source: 'pin' },
      { chatId: 'worker', accountId: PERSONAL.id, source: 'coordinator' },
      { chatId: 'free', accountId: TEAM.id, source: 'global' }
    ])
  })

  it('leaves out unknown ids, other providers and duplicates', () => {
    const deps = depsFor([
      { sessionId: 'c1', provider: 'claude' },
      { sessionId: 'x1', provider: 'codex' }
    ])
    const view = claudeChatAccountsView(deps, ['c1', 'x1', 'gone', 'c1'])
    expect(view.chats.map((chat) => chat.chatId)).toEqual(['c1'])
  })

  it('flags a pin to a removed account and falls back to the global selection', () => {
    const deps = depsFor([{ sessionId: 'c1', provider: 'claude' }])
    claudeChatAccountPinsFor(deps.router).set('c1', 'removed-account')
    expect(claudeChatAccountsView(deps, ['c1']).chats).toEqual([
      { chatId: 'c1', accountId: TEAM.id, source: 'global', stalePinId: 'removed-account' }
    ])
  })

  it('reports the running account when it differs, for "switches at next message"', () => {
    const deps = depsFor([
      { sessionId: 'moved', provider: 'claude', acquiredAccount: managed(TEAM.id) },
      { sessionId: 'idle', provider: 'claude' }
    ])
    claudeChatAccountPinsFor(deps.router).set('moved', PERSONAL.id)
    const [moved, idle] = claudeChatAccountsView(deps, ['moved', 'idle']).chats
    expect(moved).toMatchObject({ accountId: PERSONAL.id, runningAccountId: TEAM.id })
    expect(idle.runningAccountId).toBeUndefined()
  })

  it('counts workers of a coordinator', () => {
    const deps = depsFor([{ sessionId: 'coord', provider: 'claude' }], {
      workers: { coord: ['w1', 'w2'] }
    })
    expect(claudeChatAccountsView(deps, ['coord']).chats[0].workers).toBe(2)
  })

  it('reads a running terminal pane by its pin only', () => {
    const deps = depsFor([], { terminals: ['tab1:pane1', 'tab2:pane2'] })
    claudeChatAccountPinsFor(deps.router).set('terminal:tab1:pane1', PERSONAL.id)
    expect(
      claudeChatAccountsView(deps, ['terminal:tab1:pane1', 'terminal:tab2:pane2', 'terminal:gone'])
        .chats
    ).toEqual([
      { chatId: 'terminal:tab1:pane1', accountId: PERSONAL.id, source: 'pin' },
      { chatId: 'terminal:tab2:pane2', accountId: null, source: 'global' }
    ])
  })
})

describe('runningClaudeAccountId', () => {
  const none = (): boolean => false
  it('reads managed and System default launches', () => {
    expect(
      runningClaudeAccountId(
        { sessionId: 'a', provider: 'claude', acquiredAccount: managed('x') },
        none,
        'y'
      )
    ).toBe('x')
    expect(
      runningClaudeAccountId(
        { sessionId: 'a', provider: 'claude', acquiredAccount: SYSTEM },
        none,
        'y'
      )
    ).toBeNull()
  })
  it('treats a System default launch of a covered account as that account', () => {
    expect(
      runningClaudeAccountId(
        { sessionId: 'a', provider: 'claude', acquiredAccount: SYSTEM },
        (id) => id === 'y',
        'y'
      )
    ).toBe('y')
  })
  it('is undefined without a readable launch', () => {
    expect(
      runningClaudeAccountId({ sessionId: 'a', provider: 'claude' }, none, 'y')
    ).toBeUndefined()
    expect(
      runningClaudeAccountId(
        { sessionId: 'a', provider: 'claude', acquiredAccount: { recipe: 1 } },
        none,
        null
      )
    ).toBeUndefined()
  })
})
