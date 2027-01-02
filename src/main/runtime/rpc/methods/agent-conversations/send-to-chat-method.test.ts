import { describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../core'
import { SEND_TO_CHAT_METHODS } from './send-to-chat-method'

const method = SEND_TO_CHAT_METHODS[0]

function ctx(overrides: Partial<RpcContext>): RpcContext {
  const runtime = {
    parts: {
      chatHost: {
        ensureStructuredAgentSessionHost: vi.fn(async () => {
          throw new Error('must not be reached')
        })
      },
      orchestration: {
        getOrchestrationDb: vi.fn(() => {
          throw new Error('must not be reached')
        })
      }
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a refused call reads nothing past the caller fields; the fake runtime throws if it is touched.
  return { runtime, ...overrides } as unknown as RpcContext
}

const SEND = {
  from: '11111111-2222-4333-8444-555555555555',
  to: 'orca_session_id:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  kind: 'message' as const,
  message: 'hello',
  requestId: 'req-00000001'
}

describe('agent.sendToChat', () => {
  it('answers the probe for the owner desktop window', async () => {
    await expect(
      method.handler(
        { probe: true },
        ctx({ caller: { kind: 'desktop' }, clientId: 'desktop-renderer', clientKind: 'runtime' })
      )
    ).resolves.toEqual({ probe: true })
  })

  it.each([
    ['an agent CLI', { caller: { kind: 'local-cli' as const } }],
    [
      'a plugin',
      {
        caller: { kind: 'desktop' as const },
        clientId: 'desktop-renderer',
        plugin: { key: 'p', name: 'P' }
      }
    ],
    [
      'a phone',
      { caller: { kind: 'paired-device' as const, deviceId: 'd' }, clientKind: 'mobile' as const }
    ],
    [
      'a paired server',
      { caller: { kind: 'paired-device' as const, deviceId: 'd' }, pairedDeviceId: 'd' }
    ]
  ])('refuses %s, for a probe and a send, before reading any chat', async (_name, overrides) => {
    const context = ctx(overrides)
    await expect(method.handler({ probe: true }, context)).rejects.toMatchObject({
      code: 'forbidden'
    })
    await expect(method.handler(SEND, context)).rejects.toMatchObject({ code: 'forbidden' })
    expect(context.runtime.parts.chatHost.ensureStructuredAgentSessionHost).not.toHaveBeenCalled()
  })
})
