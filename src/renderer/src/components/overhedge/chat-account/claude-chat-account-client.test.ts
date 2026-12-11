import { afterEach, describe, expect, it, vi } from 'vitest'
import { RuntimeRpcCallError } from '../../../runtime/rpc/calls/runtime-rpc-result'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

const rpc = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('../../../runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (...args: unknown[]) => rpc.call(...args)
}))
// The real module pulls in the whole store; the client only needs a per-host key.
vi.mock('../../../runtime/native-chat/session-ownership/structured-agent-session-owner', () => ({
  executionHostIdForStructuredTarget: (target: RuntimeClientTarget) =>
    target.kind === 'local' ? 'local' : `env:${target.environmentId}`
}))

const {
  announceClaudeChatAccountsChanged,
  moveClaudeChat,
  onClaudeChatAccountsChanged,
  readClaudeChatAccount,
  readClaudeChatAccounts,
  resetClaudeChatAccountClientForTests
} = await import('./claude-chat-account-client')

const LOCAL: RuntimeClientTarget = { kind: 'local' }
const SERVER: RuntimeClientTarget = { kind: 'environment', environmentId: 'env-1' }

function failure(code: string): RuntimeRpcCallError {
  return new RuntimeRpcCallError({ id: '1', ok: false, error: { code, message: code } })
}

const TEAM = { id: 'aaaa1111-team', label: 'team@example.com', shortId: 'aaaa1111' }

afterEach(() => {
  rpc.call.mockReset()
  resetClaudeChatAccountClientForTests()
})

describe('readClaudeChatAccount', () => {
  it("asks the chat's own host for that chat and picks its entry", async () => {
    rpc.call.mockResolvedValue({
      accounts: [TEAM, { id: 'broken' }],
      chats: [
        { chatId: 'other', accountId: null, source: 'global' },
        { chatId: 'chat-1', accountId: TEAM.id, source: 'pin' }
      ],
      canChange: true
    })
    const read = await readClaudeChatAccount(SERVER, 'chat-1', { background: true })
    expect(rpc.call).toHaveBeenCalledWith(
      SERVER,
      'accounts.claudeChatAccounts',
      { chatIds: ['chat-1'] },
      expect.objectContaining({ background: true })
    )
    expect(read).toEqual({
      kind: 'ready',
      accounts: [TEAM],
      chat: { chatId: 'chat-1', accountId: TEAM.id, source: 'pin' },
      canChange: true
    })
  })

  it('reads a chat the host does not know as no chat, and a missing canChange as allowed', async () => {
    rpc.call.mockResolvedValue({ accounts: [TEAM], chats: [] })
    expect(await readClaudeChatAccount(LOCAL, 'chat-1')).toEqual({
      kind: 'ready',
      accounts: [TEAM],
      chat: null,
      canChange: true
    })
  })

  it('reads a malformed answer as nothing to show and nothing to change', async () => {
    rpc.call.mockResolvedValue('nope')
    expect(await readClaudeChatAccount(LOCAL, 'chat-1')).toEqual({
      kind: 'ready',
      accounts: [],
      chat: null,
      canChange: false
    })
  })

  it('hides on method_not_found and does not ask that host again', async () => {
    rpc.call.mockRejectedValueOnce(failure('method_not_found'))
    expect(await readClaudeChatAccount(SERVER, 'chat-1')).toEqual({ kind: 'unsupported' })
    expect(await readClaudeChatAccount(SERVER, 'chat-2')).toEqual({ kind: 'unsupported' })
    expect(rpc.call).toHaveBeenCalledTimes(1)
    // Another host is still asked.
    rpc.call.mockResolvedValue({ accounts: [], chats: [] })
    expect((await readClaudeChatAccount(LOCAL, 'chat-1')).kind).toBe('ready')
  })

  it('rethrows other failures so the pill can retry', async () => {
    rpc.call.mockRejectedValueOnce(failure('timeout'))
    await expect(readClaudeChatAccount(SERVER, 'chat-1')).rejects.toBeInstanceOf(
      RuntimeRpcCallError
    )
    rpc.call.mockResolvedValue({ accounts: [], chats: [] })
    expect((await readClaudeChatAccount(SERVER, 'chat-1')).kind).toBe('ready')
  })
})

describe('moveClaudeChat', () => {
  it('runs accounts.migrateClaudeChats on the chat host and keeps only strings', async () => {
    rpc.call.mockResolvedValue({ ok: true, lines: ['Moved 1 chat', 3], moved: ['chat-1', null] })
    const result = await moveClaudeChat(SERVER, { to: TEAM.id, chatIds: ['chat-1'] })
    expect(rpc.call).toHaveBeenCalledWith(
      SERVER,
      'accounts.migrateClaudeChats',
      { to: TEAM.id, chatIds: ['chat-1'] },
      expect.any(Object)
    )
    expect(result).toEqual({ ok: true, lines: ['Moved 1 chat'], moved: ['chat-1'] })
  })

  it('reads a malformed answer as a failure', async () => {
    rpc.call.mockResolvedValue(undefined)
    expect(await moveClaudeChat(LOCAL, { unpin: true, chatIds: ['chat-1'] })).toEqual({
      ok: false,
      lines: [],
      moved: []
    })
  })
})

describe('change announcements', () => {
  it('wakes the listeners of that host only, until they unsubscribe', () => {
    const server = vi.fn()
    const local = vi.fn()
    const stop = onClaudeChatAccountsChanged(SERVER, server)
    onClaudeChatAccountsChanged(LOCAL, local)
    announceClaudeChatAccountsChanged(SERVER)
    expect(server).toHaveBeenCalledTimes(1)
    expect(local).not.toHaveBeenCalled()
    stop()
    announceClaudeChatAccountsChanged(SERVER)
    expect(server).toHaveBeenCalledTimes(1)
  })
})

describe('readClaudeChatAccounts', () => {
  it('reads several chats in one call, keeps only the asked ones, and caps the ids', async () => {
    rpc.call.mockResolvedValue({
      accounts: [TEAM],
      chats: [
        { chatId: 'chat-1', accountId: TEAM.id, source: 'pin' },
        { chatId: 'stranger', accountId: null, source: 'global' },
        { chatId: 'chat-2', accountId: null, source: 'global' }
      ]
    })
    const ids = Array.from({ length: 300 }, (_, index) => `chat-${index + 1}`)
    const read = await readClaudeChatAccounts(LOCAL, ids)
    expect(rpc.call.mock.calls[0]?.[2]).toEqual({ chatIds: ids.slice(0, 256) })
    expect(read).toEqual({
      kind: 'ready',
      accounts: [TEAM],
      chats: [
        { chatId: 'chat-1', accountId: TEAM.id, source: 'pin' },
        { chatId: 'chat-2', accountId: null, source: 'global' }
      ],
      canChange: true
    })
  })

  it('settles as unsupported on method_not_found and stops asking that host', async () => {
    rpc.call.mockRejectedValue(failure('method_not_found'))
    expect(await readClaudeChatAccounts(SERVER, ['a'])).toEqual({ kind: 'unsupported' })
    expect(await readClaudeChatAccounts(SERVER, ['b'])).toEqual({ kind: 'unsupported' })
    expect(rpc.call).toHaveBeenCalledTimes(1)
  })

  it('throws on other failures so the caller keeps what it showed', async () => {
    rpc.call.mockRejectedValue(failure('timeout'))
    await expect(readClaudeChatAccounts(LOCAL, ['a'])).rejects.toBeInstanceOf(RuntimeRpcCallError)
  })
})
