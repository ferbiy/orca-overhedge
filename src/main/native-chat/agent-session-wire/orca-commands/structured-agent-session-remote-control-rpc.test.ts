import { describe, expect, it, vi } from 'vitest'
import { ClaudeRemoteControlRegistry } from '../../../claude/remote-control/claude-remote-control-registry'
import type { ClaudeManagedAccount } from '../../../../shared/agent-accounts/managed-account-types'
import { REMOTE_CONTROL_ROW_PREFIX } from './structured-agent-session-remote-control'
import {
  answerRemoteControlRequest,
  REMOTE_CONTROL_ROW_UNWRITABLE,
  remoteControlAccountLabel,
  remoteControlSessionName
} from './structured-agent-session-remote-control-rpc'

const pins = vi.hoisted(() => {
  const state: { pinned: { accountId: string; source: 'pin' } | null } = { pinned: null }
  return state
})
vi.mock('../../../claude-accounts/chat-pins/claude-chat-account-pins', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  pinnedClaudeAccountForChat: () => pins.pinned
}))

const ROW = `${REMOTE_CONTROL_ROW_PREFIX}button:row-1`

function harness(agent: string | null = 'claude') {
  const appendOrcaNotice = vi.fn(
    async (_sessionId: string, _rowId: string, _text: string, _tone?: string) => ({
      fence: 1,
      cursor: { epoch: 'e', sequence: 1 }
    })
  )
  return { appendOrcaNotice, host: { sessionAgent: () => agent, appendOrcaNotice } }
}

function connected(
  remoteControl: (enabled: boolean, name?: string) => Promise<{ session_url?: string }>
) {
  const registry = new ClaudeRemoteControlRegistry(1000)
  const spy = vi.fn(remoteControl)
  registry.observeConnection('s', { remoteControl: spy, initializationResult: async () => ({}) })
  return { registry, remoteControl: spy }
}

const deps = (registry: ClaudeRemoteControlRegistry, account?: string) => ({
  registry,
  newRowId: () => 'row-1',
  accountOf: () => account
})

describe('answerRemoteControlRequest', () => {
  it('reads status without writing a row', async () => {
    const { host, appendOrcaNotice } = harness()
    const none = new ClaudeRemoteControlRegistry()
    await expect(
      answerRemoteControlRequest(host, { sessionId: 's', action: 'status' }, deps(none))
    ).resolves.toEqual({ state: 'no-child' })
    const { registry } = connected(async () => ({}))
    await expect(
      answerRemoteControlRequest(host, { sessionId: 's', action: 'status' }, deps(registry, 'me'))
    ).resolves.toEqual({ state: 'off', account: 'me' })
    expect(appendOrcaNotice).not.toHaveBeenCalled()
  })

  it('turns on through the same row /rc writes, answering "starting" at once', async () => {
    const answer = Promise.withResolvers<{ session_url: string }>()
    const { registry, remoteControl } = connected(() => answer.promise)
    const { host, appendOrcaNotice } = harness()
    const started = await answerRemoteControlRequest(
      host,
      { sessionId: 's', action: 'enable', name: '  My\n chat ' },
      deps(registry, 'me')
    )
    expect(started).toEqual({ state: 'starting', pending: 'on', account: 'me' })
    expect(appendOrcaNotice).toHaveBeenCalledWith('s', ROW, 'Turning Remote Control on…', undefined)
    await vi.waitFor(() => expect(remoteControl).toHaveBeenCalled())
    expect(remoteControl.mock.calls[0]?.slice(0, 2)).toEqual([true, 'My chat'])
    answer.resolve({ session_url: 'https://claude.ai/code/x' })
    await vi.waitFor(() => expect(appendOrcaNotice).toHaveBeenCalledTimes(2))
    expect(appendOrcaNotice).toHaveBeenLastCalledWith(
      's',
      ROW,
      expect.stringContaining('https://claude.ai/code/x'),
      undefined
    )
    await expect(
      answerRemoteControlRequest(host, { sessionId: 's', action: 'status' }, deps(registry))
    ).resolves.toEqual({ state: 'on', url: 'https://claude.ai/code/x', name: 'My chat' })
  })

  it('turns off and reports off', async () => {
    const { registry, remoteControl } = connected(async () => ({ session_url: 'u' }))
    const { host } = harness()
    await answerRemoteControlRequest(host, { sessionId: 's', action: 'enable' }, deps(registry))
    await vi.waitFor(() => expect(registry.snapshot('s').state).toBe('on'))
    const stopping = await answerRemoteControlRequest(
      host,
      { sessionId: 's', action: 'disable' },
      deps(registry)
    )
    expect(stopping).toEqual({ state: 'starting', pending: 'off' })
    await vi.waitFor(() => expect(registry.snapshot('s')).toEqual({ state: 'off' }))
    expect(remoteControl).toHaveBeenLastCalledWith(false, undefined, expect.anything())
  })

  it('says no-child, with the /rc warning row, when Claude is not running', async () => {
    const { host, appendOrcaNotice } = harness()
    const registry = new ClaudeRemoteControlRegistry()
    await expect(
      answerRemoteControlRequest(host, { sessionId: 's', action: 'enable' }, deps(registry))
    ).resolves.toEqual({ state: 'no-child' })
    expect(appendOrcaNotice).toHaveBeenCalledWith(
      's',
      ROW,
      expect.stringContaining('not running'),
      'warning'
    )
  })

  it('reports the failure Claude gave as an error state', async () => {
    const { registry } = connected(async () => {
      throw new Error('boom')
    })
    const { host, appendOrcaNotice } = harness()
    await answerRemoteControlRequest(host, { sessionId: 's', action: 'enable' }, deps(registry))
    await vi.waitFor(() => expect(registry.snapshot('s').state).toBe('error'))
    expect(registry.snapshot('s')).toEqual({
      state: 'error',
      error: 'Remote Control is unavailable: boom'
    })
    expect(appendOrcaNotice).toHaveBeenLastCalledWith(
      's',
      ROW,
      'Remote Control is unavailable: boom',
      'error'
    )
  })

  it('changes nothing when the row cannot be written', async () => {
    const { registry, remoteControl } = connected(async () => ({}))
    const host = { sessionAgent: () => 'claude', appendOrcaNotice: async () => null }
    await expect(
      answerRemoteControlRequest(host, { sessionId: 's', action: 'enable' }, deps(registry))
    ).resolves.toEqual({ state: 'error', error: REMOTE_CONTROL_ROW_UNWRITABLE })
    expect(remoteControl).not.toHaveBeenCalled()
  })

  it('refuses chats that are not Claude', async () => {
    const { host } = harness('codex')
    await expect(
      answerRemoteControlRequest(host, { sessionId: 's', action: 'status' }, {})
    ).rejects.toThrow(/Claude chats only/u)
  })
})

describe('remoteControlSessionName', () => {
  it('keeps one trimmed line; blank means none', () => {
    expect(remoteControlSessionName(' a \n b ')).toBe('a b')
    expect(remoteControlSessionName('   ')).toBeUndefined()
    expect(remoteControlSessionName(undefined)).toBeUndefined()
  })
})

describe('remoteControlAccountLabel', () => {
  const account = (id: string): ClaudeManagedAccount => ({
    id,
    email: `${id}@example.test`,
    managedAuthPath: `/x/${id}`,
    authMethod: 'subscription-oauth',
    createdAt: 0,
    updatedAt: 0,
    lastAuthenticatedAt: 0
  })
  const router = (selected: string | null, accounts = [account('a'), account('b')]) => ({
    pointerPath: '/nonexistent/pointer',
    listAccounts: () => accounts,
    selectedProfile: () => (selected ? { accountId: selected } : null)
  })
  const record = (acquired?: string) => ({
    sessionId: 's',
    provider: 'claude',
    ...(acquired
      ? { acquiredAccount: { recipe: { route: 'managed', accountId: acquired } } }
      : {})
  })

  it('prefers the account the live Claude acquired, then the pin, then the host default', () => {
    pins.pinned = { accountId: 'b', source: 'pin' }
    expect(remoteControlAccountLabel(router('a'), record('a'))).toBe('a@example.test')
    expect(remoteControlAccountLabel(router('a'), record())).toBe('b@example.test')
    pins.pinned = null
    expect(remoteControlAccountLabel(router('a'), record())).toBe('a@example.test')
  })

  it('is absent without managed accounts or a known account', () => {
    expect(remoteControlAccountLabel(router('a', []), record())).toBeUndefined()
    expect(remoteControlAccountLabel(router('zzz'), record())).toBeUndefined()
  })
})
