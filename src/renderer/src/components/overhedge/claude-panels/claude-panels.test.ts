import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: rpc.call }))
const memoryOpen = vi.hoisted(() => ({ open: vi.fn() }))
vi.mock('./claude-memory-open', () => ({ openClaudeMemoryFile: memoryOpen.open }))

import {
  callClaudeStatus,
  claudeStatusPanelSupported,
  resetClaudeStatusClientForTests
} from './claude-status-client'
import {
  claudePanelTarget,
  closeOverhedgeClaudePanel,
  subscribeForTests,
  type OverhedgeClaudePanelRequest
} from './claude-panels-open'
import { overhedgeClaudePanelOpener } from './claude-panel-opener'
import { readClaudePanel } from './claude-panel-read'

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
    expect(open('permissions')).toBe(false)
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

  it('opens /memory with a file opener on the chat host, and declines where the host lacks it', async () => {
    const seen: (OverhedgeClaudePanelRequest | null)[] = []
    const stop = subscribeForTests((request) => seen.push(request))
    const withWorkspace = { ...transport, worktreeId: 'wt-1' }
    expect(overhedgeClaudePanelOpener(withWorkspace)!('memory')).toBe(true)
    stop()
    const request = seen.at(-1)
    expect(request?.panel).toBe('memory')
    request?.openFile?.('/w/CLAUDE.md', '/w')
    expect(memoryOpen.open).toHaveBeenCalledWith('/w/CLAUDE.md', {
      worktreeId: 'wt-1',
      worktreePath: '/w',
      runtimeEnvironmentId: 'env-1'
    })
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await readClaudePanel('agentSession.claudeMemory', server, 'chat-1')
    expect(overhedgeClaudePanelOpener({ ...withWorkspace })!('memory')).toBe(false)
  })

  it('leaves a command the session itself reports to Claude (drift guard)', () => {
    const own = [{ name: 'memory', kind: 'command' as const, description: 'My own memory command' }]
    expect(
      overhedgeClaudePanelOpener({ ...transport, worktreeId: 'wt-1', sessionCommands: own })!(
        'memory'
      )
    ).toBe(false)
    const orcaRow = [
      {
        name: 'memory',
        kind: 'command' as const,
        description: 'Show the CLAUDE.md files and auto memory Claude reads here'
      }
    ]
    expect(
      overhedgeClaudePanelOpener({ ...transport, worktreeId: 'wt-1', sessionCommands: orcaRow })!(
        'memory'
      )
    ).toBe(true)
  })

  it('opens /hooks like /memory, and declines where the host lacks its read', async () => {
    const withWorkspace = { ...transport, worktreeId: 'wt-1' }
    expect(overhedgeClaudePanelOpener(withWorkspace)!('hooks')).toBe(true)
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await readClaudePanel('agentSession.claudeHooks', server, 'chat-1')
    expect(overhedgeClaudePanelOpener({ ...withWorkspace })!('hooks')).toBe(false)
    expect(overhedgeClaudePanelOpener({ ...withWorkspace })!('memory')).toBe(true)
  })

  it('opens /add-dir with the typed path, and declines where the host lacks it', async () => {
    const seen: (OverhedgeClaudePanelRequest | null)[] = []
    const stop = subscribeForTests((request) => seen.push(request))
    expect(overhedgeClaudePanelOpener(transport)!('add-dir', { argument: '/w/docs' })).toBe(true)
    stop()
    expect(seen.at(-1)).toMatchObject({ panel: 'add-dir', argument: '/w/docs' })
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await readClaudePanel('agentSession.claudeFolders', server, 'chat-1')
    expect(overhedgeClaudePanelOpener({ ...transport })!('add-dir')).toBe(false)
  })

  it('opens /export with the typed name and a file opener, and declines where the host lacks it', async () => {
    const seen: (OverhedgeClaudePanelRequest | null)[] = []
    const stop = subscribeForTests((request) => seen.push(request))
    expect(
      overhedgeClaudePanelOpener({ ...transport, worktreeId: 'wt-1' })!('export', {
        argument: 'notes.txt'
      })
    ).toBe(true)
    stop()
    expect(seen.at(-1)).toMatchObject({ panel: 'export', argument: 'notes.txt' })
    expect(seen.at(-1)?.openFile).toBeTypeOf('function')
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await readClaudePanel('agentSession.claudeExport', server, 'chat-1')
    expect(overhedgeClaudePanelOpener({ ...transport })!('export')).toBe(false)
  })
})
