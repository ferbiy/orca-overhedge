import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: rpc.call }))

import {
  callClaudeStatus,
  claudeStatusPanelSupported,
  resetClaudeStatusClientForTests
} from './claude-status-client'
import {
  claudePanelTarget,
  closeOverhedgeClaudePanel,
  subscribeForTests
} from './claude-panels-open'
import { overhedgeClaudePanelOpener } from './claude-panel-opener'

const server = { kind: 'environment', environmentId: 'env-1' } as const

describe('claude status client', () => {
  beforeEach(() => {
    rpc.call.mockReset()
    resetClaudeStatusClientForTests()
  })

  it("reads the chat's status from its own host", async () => {
    rpc.call.mockResolvedValue({ sessionId: 's', running: true })
    await expect(callClaudeStatus(server, 's')).resolves.toEqual({
      kind: 'answer',
      status: { sessionId: 's', running: true }
    })
    expect(rpc.call).toHaveBeenCalledWith(
      server,
      'agentSession.claudeStatus',
      { sessionId: 's' },
      expect.objectContaining({ timeoutMs: expect.any(Number) })
    )
  })

  it('remembers a host whose Orca predates the panel, and only that host', async () => {
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await expect(callClaudeStatus(server, 's')).resolves.toEqual({ kind: 'unsupported' })
    expect(claudeStatusPanelSupported(server)).toBe(false)
    expect(claudeStatusPanelSupported({ kind: 'local' })).toBe(true)
  })

  it('reports other failures without hiding the panel', async () => {
    rpc.call.mockRejectedValue(new Error('timed out'))
    await expect(callClaudeStatus(server, 's')).resolves.toEqual({
      kind: 'unreachable',
      error: 'timed out'
    })
    expect(claudeStatusPanelSupported(server)).toBe(true)
  })
})

describe('claudePanelTarget', () => {
  it("maps the composer's runtime to the chat's host", () => {
    expect(claudePanelTarget({ runtime: 'local', runtimeEnvironmentId: null })).toEqual({
      kind: 'local'
    })
    expect(claudePanelTarget({ runtime: 'remote', runtimeEnvironmentId: 'env-1' })).toEqual(server)
    expect(claudePanelTarget({ runtime: 'remote', runtimeEnvironmentId: null })).toBeNull()
  })
})

describe('overhedgeClaudePanelOpener', () => {
  beforeEach(() => {
    resetClaudeStatusClientForTests()
    closeOverhedgeClaudePanel()
  })

  const transport = {
    sessionId: 'chat-1',
    runtime: 'remote' as const,
    runtimeEnvironmentId: 'env-1',
    mcpPanel: { open: vi.fn() }
  }

  it('opens the status panel for the chat on its host, once per transport', () => {
    const open = overhedgeClaudePanelOpener(transport)!
    expect(overhedgeClaudePanelOpener(transport)).toBe(open)
    expect(open('status')).toBe(true)
    expect(open('memory')).toBe(false)
    expect(overhedgeClaudePanelOpener(undefined)).toBeUndefined()
  })

  it('declines on a host known to lack the panel, so the command is sent instead', async () => {
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await callClaudeStatus(server, 'chat-1')
    expect(overhedgeClaudePanelOpener({ ...transport })!('status')).toBe(false)
  })

  it('opens /help with the chat catalog and composer insert, even where /status is unsupported', async () => {
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await callClaudeStatus(server, 'chat-1')
    const commands = [{ name: 'deploy', kind: 'command' as const }]
    const insert = vi.fn()
    const seen: unknown[] = []
    const stop = subscribeForTests((request) => seen.push(request))
    expect(
      overhedgeClaudePanelOpener({ ...transport, sessionCommands: commands })!('help', { insert })
    ).toBe(true)
    stop()
    expect(seen.at(-1)).toMatchObject({ panel: 'help', sessionId: 'chat-1', commands, insert })
  })
})
