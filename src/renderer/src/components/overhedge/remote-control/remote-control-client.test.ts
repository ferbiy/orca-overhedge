import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: rpc.call }))

import {
  callRemoteControl,
  remoteControlHostKey,
  resetRemoteControlClientForTests
} from './remote-control-client'

const server = { kind: 'environment', environmentId: 'env-1' } as const

describe('remote control client', () => {
  beforeEach(() => {
    rpc.call.mockReset()
    resetRemoteControlClientForTests()
  })

  it('calls the chat host, reading status in the background', async () => {
    rpc.call.mockResolvedValue({ state: 'off' })
    await expect(callRemoteControl(server, { sessionId: 's', action: 'status' })).resolves.toEqual({
      kind: 'answer',
      answer: { state: 'off' }
    })
    expect(rpc.call).toHaveBeenCalledWith(
      server,
      'agentSession.remoteControl',
      { sessionId: 's', action: 'status' },
      expect.objectContaining({ background: true })
    )
    rpc.call.mockResolvedValue({ state: 'starting', pending: 'on' })
    await callRemoteControl(server, { sessionId: 's', action: 'enable', name: 'n' })
    expect(rpc.call.mock.calls[1]?.[3]).not.toHaveProperty('background')
  })

  it('hides on hosts whose Orca predates the method', async () => {
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    await expect(callRemoteControl(server, { sessionId: 's', action: 'status' })).resolves.toEqual({
      kind: 'unsupported'
    })
  })

  it('reports other failures as unreachable', async () => {
    rpc.call.mockRejectedValue(new Error('timed out'))
    await expect(callRemoteControl(server, { sessionId: 's', action: 'status' })).resolves.toEqual({
      kind: 'unreachable',
      error: 'timed out'
    })
  })

  it('keys hosts by runtime', () => {
    expect(remoteControlHostKey({ kind: 'local' })).toBe('local')
    expect(remoteControlHostKey(server)).toBe('environment:env-1')
  })
})
