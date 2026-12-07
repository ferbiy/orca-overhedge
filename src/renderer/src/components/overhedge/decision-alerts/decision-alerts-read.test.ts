import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: rpc.call }))

import { resetClaudePanelReadsForTests } from '../claude-panels/claude-panel-read'
import { readChatOpenDecisions } from './decision-alerts-read'

describe('reading a chat open decisions on its host', () => {
  beforeEach(() => {
    rpc.call.mockReset()
    resetClaudePanelReadsForTests()
  })

  it('asks the chat own server for a remote chat', async () => {
    rpc.call.mockResolvedValue({ sessionId: 's1', open: [] })
    const target = { kind: 'environment' as const, environmentId: 'env-1' }
    expect(await readChatOpenDecisions(target, 's1')).toEqual({
      kind: 'answer',
      value: { sessionId: 's1', open: [] }
    })
    expect(rpc.call).toHaveBeenCalledWith(
      target,
      'agentSession.overhedgeOpenDecisions',
      { sessionId: 's1' },
      expect.anything()
    )
  })

  it('reports an older server as unsupported', async () => {
    rpc.call.mockRejectedValue(Object.assign(new Error('nope'), { code: 'method_not_found' }))
    expect(await readChatOpenDecisions({ kind: 'local' }, 's1')).toEqual({ kind: 'unsupported' })
  })
})
