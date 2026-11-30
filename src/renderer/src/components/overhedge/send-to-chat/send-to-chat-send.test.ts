import { describe, expect, it, vi } from 'vitest'
import { probeSendToChat, sendToChat, sendToChatToast } from './send-to-chat-send'
import type { SendToChatRow } from './send-to-chat-view-model'

const recipient: SendToChatRow = {
  key: 'runtime:env-1:orca_session_id:server-chat-0001',
  name: 'MAESTRO',
  named: true,
  secondary: 'maestro · orca-ide · Claude chat',
  state: 'done',
  agent: 'claude',
  address: 'orca_session_id:server-chat-0001',
  hostId: 'runtime:env-1',
  hostLabel: 'orca-ide',
  on: 'orca-ide'
}

const args = {
  from: '11111111-2222-4333-8444-555555555555',
  fromLabel: 'maestro-api',
  recipient,
  kind: 'handoff' as const,
  message: 'Take over the review',
  includeLink: true,
  requestId: 'req-00000001'
}

function rpcError(code: string, message: string, data?: unknown) {
  return Object.assign(new Error(message), {
    code,
    response: { ok: false, error: { code, message, data } }
  })
}

describe('probeSendToChat', () => {
  it('hides the controls on method_not_found and on a refusal', async () => {
    expect(await probeSendToChat(vi.fn(async () => ({ probe: true })))).toBe(true)
    expect(
      await probeSendToChat(
        vi.fn(async () => {
          throw rpcError('method_not_found', 'Unknown method')
        })
      )
    ).toBe(false)
    expect(
      await probeSendToChat(
        vi.fn(async () => {
          throw rpcError('forbidden', 'no')
        })
      )
    ).toBe(false)
  })
})

describe('sendToChat', () => {
  it('calls agent.sendToChat with the recipient, --on and the request id', async () => {
    const call = vi.fn(async () => ({ messageId: 'm1', to: recipient.address, warnings: [] }))
    const outcome = await sendToChat(call, args)
    expect(call).toHaveBeenCalledWith('agent.sendToChat', {
      from: args.from,
      fromLabel: 'maestro-api',
      to: recipient.address,
      on: 'orca-ide',
      toLabel: recipient.name,
      kind: 'handoff',
      message: 'Take over the review',
      includeLink: true,
      requestId: 'req-00000001'
    })
    expect(outcome).toEqual({ delivery: { state: 'delivered' }, keepDraft: false })
  })

  it('reports queued behind a running turn, and held when the gate held it', async () => {
    const working = { ...args, recipient: { ...recipient, state: 'working' } }
    expect(
      (
        await sendToChat(
          vi.fn(async () => ({ messageId: 'm', to: 't', warnings: [] })),
          working
        )
      ).delivery
    ).toEqual({ state: 'queued' })
    expect(
      (
        await sendToChat(
          vi.fn(async () => ({
            messageId: 'm',
            to: 't',
            warnings: [{ code: 'recipient_delivery_held', message: 'Waiting for approval' }]
          })),
          working
        )
      ).delivery
    ).toEqual({ state: 'held', reason: 'Waiting for approval' })
  })

  it('keeps the draft on a refusal and on a lost answer', async () => {
    const refused = await sendToChat(
      vi.fn(async () => {
        throw rpcError('not_live', 'Agent session is not running', { effectsApplied: false })
      }),
      args
    )
    expect(refused).toEqual({
      delivery: { state: 'refused', reason: 'Agent session is not running' },
      keepDraft: true
    })
    const lost = await sendToChat(
      vi.fn(async () => {
        throw new Error('timed out')
      }),
      args
    )
    expect(lost).toEqual({ delivery: { state: 'unknown', reason: 'timed out' }, keepDraft: true })
  })
})

describe('sendToChatToast', () => {
  it('words each delivery state', () => {
    expect(
      sendToChatToast({ delivery: { state: 'delivered' }, keepDraft: false }, recipient)
    ).toEqual({
      tone: 'success',
      title: 'Delivered to MAESTRO (orca-ide)'
    })
    expect(
      sendToChatToast({ delivery: { state: 'queued' }, keepDraft: false }, recipient).title
    ).toBe('Queued for MAESTRO (orca-ide)')
    expect(
      sendToChatToast({ delivery: { state: 'refused', reason: 'no' }, keepDraft: true }, recipient)
    ).toMatchObject({ tone: 'error', title: 'Not sent to MAESTRO (orca-ide)', description: 'no' })
  })
})
