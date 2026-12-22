import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import {
  buildClaudeMigrationPlan,
  FOLLOW_HOST_DEFAULT_LABEL,
  reviseClaudeMigrationRow,
  UNKNOWN_ACCOUNT_LABEL,
  type ClaudeCurrentAccount,
  type ClaudeMigrationPlanInput
} from './claude-chat-account-plan'
import { buildClaudeChatDirectory } from './claude-chat-directory'
import { runClaudeChatMigration } from './claude-chat-account-commands'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'

const LABELS: Record<string, string> = { team: 'team@example.com', me: 'me@example.com' }

function input(overrides: Partial<ClaudeMigrationPlanInput>): ClaudeMigrationPlanInput {
  const current: Record<string, ClaudeCurrentAccount> = {
    coord: { accountId: 'team', source: 'pin' },
    w1: { accountId: 'team', source: 'coordinator' },
    w2: { accountId: 'me', source: 'pin' },
    solo: { accountId: 'team', source: 'global' },
    'terminal:p1': { accountId: null, source: 'unknown' }
  }
  return {
    steps: [],
    unknown: [],
    target: { id: 'me', label: LABELS.me },
    dryRun: true,
    restartTerminals: false,
    isKnown: (id) => id in current,
    isTerminal: (id) => id.startsWith('terminal:'),
    current: (id) => current[id] ?? { accountId: null, source: 'unknown' },
    labelOf: (id) => (id ? (LABELS[id] ?? id) : 'System default'),
    workersOf: (id) => (id === 'coord' ? ['w1', 'w2'] : []),
    coordinatorOf: (id) => (id === 'w1' || id === 'w2' ? 'coord' : null),
    ...overrides
  }
}

describe('buildClaudeMigrationPlan', () => {
  it('lists a coordinator, then its unselected workers as related rows', () => {
    const plan = buildClaudeMigrationPlan(
      input({ steps: [{ orcaSessionId: 'coord', role: 'chat' }] })
    )
    expect(plan.map((row) => [row.chatId, row.role, row.included])).toEqual([
      ['coord', 'coordinator', true],
      ['w1', 'worker', false],
      ['w2', 'worker', false]
    ])
    expect(plan[0]).toMatchObject({
      from: { accountId: 'team', label: LABELS.team, source: 'pin' },
      to: { accountId: 'me', label: LABELS.me },
      restart: 'auto',
      status: 'ready',
      kind: 'chat'
    })
    // A worker on its coordinator's pin follows it; one pinned to the target already is unchanged.
    expect(plan[1]).toMatchObject({ coordinatorId: 'coord', followsCoordinator: true })
    expect(plan[2]).toMatchObject({ status: 'unchanged', restart: 'none' })
  })

  it('keeps crew roles for chats selected by id and marks moved rows after a real run', () => {
    const plan = buildClaudeMigrationPlan(
      input({
        dryRun: false,
        steps: [
          { orcaSessionId: 'w1', role: 'chat' },
          { orcaSessionId: 'solo', role: 'chat' }
        ]
      })
    )
    expect(plan.map((row) => [row.chatId, row.role, row.status])).toEqual([
      ['w1', 'worker', 'moved'],
      ['solo', 'chat', 'moved']
    ])
    expect(plan[0].coordinatorId).toBe('coord')
  })

  it('says a terminal restarts by hand unless the request restarts it, with its command', () => {
    const manual = buildClaudeMigrationPlan(
      input({
        steps: [{ orcaSessionId: 'terminal:p1', role: 'chat' }],
        manualCommandOf: () => 'claude --resume x'
      })
    )
    expect(manual[0]).toMatchObject({
      kind: 'terminal',
      restart: 'manual',
      manualCommand: 'claude --resume x',
      from: { accountId: null, label: UNKNOWN_ACCOUNT_LABEL, source: 'unknown' }
    })
    const auto = buildClaudeMigrationPlan(
      input({ steps: [{ orcaSessionId: 'terminal:p1', role: 'chat' }], restartTerminals: true })
    )
    expect(auto[0].restart).toBe('auto')
  })

  it('unpins to "Follow host default"; a chat with no pin of its own is unchanged', () => {
    const plan = buildClaudeMigrationPlan(
      input({
        target: null,
        steps: [
          { orcaSessionId: 'solo', role: 'chat' },
          { orcaSessionId: 'w2', role: 'chat' }
        ]
      })
    )
    expect(plan[0]).toMatchObject({
      to: { accountId: null, label: FOLLOW_HOST_DEFAULT_LABEL },
      status: 'unchanged'
    })
    expect(plan[1]).toMatchObject({ status: 'ready', restart: 'auto' })
  })

  it('lists ids that are no Claude chat as skipped, and carries names and workspaces', () => {
    const plan = buildClaudeMigrationPlan(
      input({
        steps: [{ orcaSessionId: 'solo', role: 'chat' }],
        unknown: [{ orcaSessionId: 'nope', role: 'chat' }],
        facts: (id) =>
          id === 'solo'
            ? { workspaceId: 'repo::/w', userName: 'planner', orcaTitle: 'Fix the build' }
            : undefined
      })
    )
    expect(plan[0]).toMatchObject({ title: 'planner', workspaceId: 'repo::/w' })
    expect(plan[1]).toMatchObject({ chatId: 'nope', status: 'skipped' })
  })

  it('revises the selected row of a chat in place', () => {
    const plan = buildClaudeMigrationPlan(
      input({ steps: [{ orcaSessionId: 'terminal:p1', role: 'chat' }] })
    )
    reviseClaudeMigrationRow(plan, 'terminal:p1', { status: 'failed', detail: 'busy' })
    reviseClaudeMigrationRow(plan, 'missing', { status: 'failed' })
    expect(plan[0]).toMatchObject({ status: 'failed', detail: 'busy' })
  })
})

describe('buildClaudeChatDirectory', () => {
  const directory = buildClaudeChatDirectory({
    records: [
      {
        sessionId: 'aaaaaaaa1',
        provider: 'claude',
        location: { workspaceId: 'ws1' },
        conversationName: 'maestro',
        conversationNameSource: 'user'
      },
      {
        sessionId: 'bbbbbbbb2',
        provider: 'claude',
        location: { workspaceId: 'ws1' },
        conversationName: 'Fix flaky test'
      },
      { sessionId: 'cccccccc3', provider: 'claude', location: { workspaceId: 'ws2' } },
      { sessionId: 'dddddddd4', provider: 'codex', location: { workspaceId: 'ws1' } },
      { sessionId: 'eeeeeeee5', provider: 'claude', location: { workspaceId: 'ws1' } }
    ],
    terminals: [
      { paneKey: 'tab:1', agentType: 'claude', worktreeId: 'ws2' },
      { paneKey: 'tab:2', agentType: 'codex', worktreeId: 'ws2' }
    ],
    visibleSessionIds: new Set(['aaaaaaaa1', 'bbbbbbbb2', 'cccccccc3', 'dddddddd4'])
  })

  it('keeps a user name apart from Orca title and never makes one up', () => {
    expect(directory.facts('aaaaaaaa1')).toEqual({ workspaceId: 'ws1', userName: 'maestro' })
    expect(directory.facts('bbbbbbbb2')).toEqual({
      workspaceId: 'ws1',
      orcaTitle: 'Fix flaky test'
    })
    expect(directory.facts('cccccccc3')).toEqual({ workspaceId: 'ws2' })
    expect(directory.facts('dddddddd4')).toBeUndefined()
  })

  it('lists open Claude chats and Claude terminals of the asked workspaces', () => {
    expect(directory.inWorkspaces(['ws1'])).toEqual(['aaaaaaaa1', 'bbbbbbbb2'])
    expect(directory.inWorkspaces(['ws2'])).toEqual(['cccccccc3', 'terminal:tab:1'])
    expect(directory.inWorkspaces([])).toEqual([])
  })
})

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

let dir: string | undefined
afterEach(() => {
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

describe('runClaudeChatMigration plan', () => {
  it('selects the chats of a workspace and returns rows and accounts beside the lines', () => {
    dir = mkdtempSync(join(tmpdir(), 'plan-'))
    const team = account('aaaa1111-team', 'team@example.com')
    const me = account('bbbb2222-personal', 'me@example.com')
    const router = {
      pointerPath: join(dir, 'claude-profiles', 'selected-host'),
      savedAccounts: () => [team, me],
      selectedProfile: () => ({ accountId: team.id }),
      coveredBySystemDefault: () => false,
      accountHome: (id: string) => `/profiles/${id}/home`,
      systemDefaultHome: () => '/home/u/.claude'
    }
    const records = [
      {
        sessionId: 'aaaaaaaa1',
        provider: 'claude',
        location: { workspaceId: 'ws1' },
        conversationName: 'planner',
        conversationNameSource: 'user' as const
      },
      { sessionId: 'bbbbbbbb2', provider: 'claude', location: { workspaceId: 'ws2' } }
    ]
    const deps = {
      router,
      records: () => records,
      orchestrationDb: () => null,
      directory: buildClaudeChatDirectory({ records, terminals: [] })
    }
    const dry = runClaudeChatMigration(deps, {
      to: 'me@example.com',
      inWorkspaces: ['ws1'],
      dryRun: true
    })
    expect(dry.lines[0]).toBe(`Would move 1 chat(s) to me@example.com (${me.id}):`)
    expect(dry.plan).toEqual([
      expect.objectContaining({
        chatId: 'aaaaaaaa1',
        title: 'planner',
        workspaceId: 'ws1',
        role: 'chat',
        from: { accountId: team.id, label: 'team@example.com', source: 'global' },
        to: { accountId: me.id, label: 'me@example.com' },
        status: 'ready'
      })
    ])
    expect(dry.accounts).toEqual([
      { id: team.id, label: 'team@example.com', selected: true },
      { id: me.id, label: 'me@example.com', selected: false }
    ])
    expect(claudeChatAccountPinsFor(router).all()).toEqual({})
    const real = runClaudeChatMigration(deps, { to: me.id, chatIds: ['aaaaaaaa1'] })
    expect(real.plan?.[0].status).toBe('moved')
    expect(claudeChatAccountPinsFor(router).all()).toEqual({ aaaaaaaa1: me.id })
  })
})
