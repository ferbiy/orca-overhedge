import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeManagedAccount } from '#shared/agent-accounts/managed-account-types'
import { eraseRpcMethods, type RpcContext } from '../../core'
import type { RpcCallerScope } from '../../callers/rpc-caller-scope'

const state = vi.hoisted((): { host: unknown; router: unknown } => ({
  host: null,
  router: undefined
}))
vi.mock(
  '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry',
  () => ({
    getStructuredAgentSessionHost: () => state.host
  })
)
vi.mock('../../../../claude-accounts/profiles/routing/claude-profile-installed-router', () => ({
  getClaudeProfileRouter: () => state.router
}))
vi.mock('./claude-terminal-restart-port', () => ({
  agentStatusRows: () => [],
  terminalRestartPort: () => null
}))

const { CLAUDE_CHAT_ACCOUNT_METHODS } = await import('./claude-chat-account-rpc')

const read = eraseRpcMethods(CLAUDE_CHAT_ACCOUNT_METHODS).find(
  (method) => method.name === 'accounts.claudeChatAccounts'
)!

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

let dir: string | undefined
afterEach(() => {
  state.host = null
  state.router = undefined
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

function install(records: { sessionId: string; provider: string }[]): void {
  dir = mkdtempSync(join(tmpdir(), 'chat-account-rpc-'))
  state.router = {
    pointerPath: join(dir, 'claude-profiles', 'selected-host'),
    savedAccounts: () => [TEAM],
    selectedProfile: () => ({ accountId: TEAM.id }),
    coveredBySystemDefault: () => false,
    accountHome: (id: string) => `/profiles/${id}/home`,
    systemDefaultHome: () => '/home/u/.claude'
  }
  state.host = {
    deps: {
      store: {
        listRecords: () => records,
        getRecord: (id: string) => records.find((record) => record.sessionId === id) ?? null,
        isSessionUnreadable: () => false
      }
    }
  }
}

function context(callerScope?: RpcCallerScope): RpcContext {
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the read reaches the runtime only for the orchestration db, whose failure it catches.
    runtime: {
      parts: {
        orchestration: {
          getOrchestrationDb: () => {
            throw new Error('no db')
          }
        }
      }
    } as unknown as RpcContext['runtime'],
    caller: { kind: 'local-cli' },
    callerScope
  }
}

async function call(params: unknown, ctx: RpcContext): Promise<unknown> {
  if ('stream' in read) {
    throw new Error('read streams')
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests pass raw params to the handler on purpose; the method's schema is exercised separately.
  return read.handler(params as never, ctx)
}

describe('accounts.claudeChatAccounts', () => {
  it('answers no accounts on a host without chat sessions or managed accounts', async () => {
    expect(await call({ chatIds: ['chat-1'] }, context())).toEqual({
      accounts: [],
      chats: [],
      canChange: true
    })
  })

  it("lists the host's accounts and each requested Claude chat's account and source", async () => {
    install([
      { sessionId: 'chat-1', provider: 'claude' },
      { sessionId: 'codex-1', provider: 'codex' }
    ])
    expect(await call({ chatIds: ['chat-1', 'codex-1', 'gone'] }, context())).toEqual({
      accounts: [{ id: TEAM.id, label: 'team@example.com', shortId: 'aaaa1111' }],
      chats: [{ chatId: 'chat-1', accountId: TEAM.id, source: 'global' }],
      canChange: true
    })
  })

  it('tells a caller without accounts-admin that it may look but not change', async () => {
    install([{ sessionId: 'chat-1', provider: 'claude' }])
    const result = await call({ chatIds: ['chat-1'] }, context({ kind: 'mobile' }))
    expect(result).toMatchObject({ canChange: false })
    const paired = await call(
      { chatIds: ['chat-1'] },
      context({ kind: 'runtime-paired', grants: [] })
    )
    // accounts-admin is part of the standard paired grant set.
    expect(paired).toMatchObject({ canChange: true })
  })
})
