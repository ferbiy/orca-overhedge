import { describe, expect, it, vi } from 'vitest'
import { isOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import {
  refuseUnlessOwnerDesktop,
  sendToChatMail,
  SendToChatRequests,
  type SendToChatDeps
} from './send-to-chat-mail'
import type { SendToChatRequest } from '../../shared/chat-mentions/send-to-chat-contract'

const SENDER = '11111111-2222-4333-8444-555555555555'

function sessionId(id: string) {
  if (!isOrcaSessionId(id)) {
    throw new Error(`not a session id: ${id}`)
  }
  return id
}

function deps(overrides: Partial<SendToChatDeps> = {}): SendToChatDeps {
  return {
    readActingSession: vi.fn(async (id: string) => ({
      sessionId: sessionId(id),
      record: { location: { workspaceId: 'ws-1' } }
    })),
    partyOf: vi.fn((id) => ({
      address: `orca_session_id:${id}`,
      terminalHandle: null,
      paneKey: null,
      orcaSessionId: id
    })),
    send: vi.fn(async () => ({
      message: { id: 'msg-1' },
      warnings: [{ code: 'recipient_delivery_held', message: 'held until approved' }]
    })),
    ...overrides
  }
}

function request(overrides: Partial<SendToChatRequest> = {}): SendToChatRequest {
  return {
    from: SENDER,
    fromLabel: 'maestro-api',
    to: 'orca_session_id:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    kind: 'question',
    message: 'Is the API change ready?',
    includeLink: false,
    requestId: 'req-00000001',
    ...overrides
  }
}

describe('refuseUnlessOwnerDesktop', () => {
  const owner = {
    caller: { kind: 'desktop' } as const,
    clientId: 'desktop-renderer',
    clientKind: 'runtime' as const
  }

  it("lets the owner's desktop window through", () => {
    expect(() => refuseUnlessOwnerDesktop(owner)).not.toThrow()
    expect(() =>
      refuseUnlessOwnerDesktop({ ...owner, callerScope: { kind: 'owner' } })
    ).not.toThrow()
  })

  it.each([
    ['the orca CLI an agent runs', { ...owner, caller: { kind: 'local-cli' as const } }],
    ['no established caller', { ...owner, caller: undefined }],
    ['another client id', { ...owner, clientId: 'cli-socket' }],
    ['a plugin', { ...owner, plugin: { key: 'p', name: 'Plugin' } }],
    ['a paired device', { ...owner, pairedDeviceId: 'device-1' }],
    [
      'a paired desktop',
      { ...owner, caller: { kind: 'paired-device' as const, deviceId: 'device-1' } }
    ],
    ['a phone', { ...owner, clientKind: 'mobile' as const }],
    ['a mobile scope', { ...owner, callerScope: { kind: 'mobile' as const } }],
    [
      'a paired server scope',
      { ...owner, callerScope: { kind: 'runtime-paired' as const, grants: [] } }
    ]
  ])('refuses %s before anything is sent', (_name, ctx) => {
    let caught: unknown
    try {
      refuseUnlessOwnerDesktop(ctx)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(OrchestrationError)
    expect(caught).toMatchObject({ code: 'forbidden', data: { effectsApplied: false } })
  })
})

describe('sendToChatMail', () => {
  it("sends as the verified chat's own mailbox through orchestration.send", async () => {
    const d = deps()
    const receipt = await sendToChatMail(request({ on: 'orca-ide', includeLink: true }), d)
    expect(d.readActingSession).toHaveBeenCalledWith(SENDER)
    const [params, caller] = vi.mocked(d.send).mock.calls[0]!
    expect(caller).toMatchObject({
      address: `orca_session_id:${SENDER}`,
      sessionId: SENDER,
      workspaceId: 'ws-1'
    })
    expect(params).toMatchObject({
      from: `orca_session_id:${SENDER}`,
      to: request().to,
      on: 'orca-ide',
      type: 'question',
      subject: 'Question from the user'
    })
    expect(params.body.split('\n')[0]).toBe('Written by the user in Orca, via chat "maestro-api"')
    expect(params.body).toContain('Is the API change ready?')
    expect(params.body).toContain("on the user's computer")
    expect(receipt).toEqual({
      messageId: 'msg-1',
      to: request().to,
      warnings: [{ code: 'recipient_delivery_held', message: 'held until approved' }]
    })
  })

  it('maps Message to status mail and leaves --on out on the same host', async () => {
    const d = deps()
    await sendToChatMail(request({ kind: 'message' }), d)
    const [params] = vi.mocked(d.send).mock.calls[0]!
    expect(params.type).toBe('status')
    expect(params.subject).toBe('Message from the user')
    expect(params).not.toHaveProperty('on')
  })

  it('refuses a message that would run a command, without reading the sender', async () => {
    const d = deps()
    await expect(sendToChatMail(request({ message: '/clear' }), d)).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    expect(d.readActingSession).not.toHaveBeenCalled()
    expect(d.send).not.toHaveBeenCalled()
  })

  it('passes on a sender upstream will not let act', async () => {
    const d = deps({
      readActingSession: vi.fn(async () => {
        throw new OrchestrationError('not_live', 'not on this host', { effectsApplied: false })
      })
    })
    await expect(sendToChatMail(request(), d)).rejects.toMatchObject({ code: 'not_live' })
    expect(d.send).not.toHaveBeenCalled()
  })
})

describe('SendToChatRequests', () => {
  it('answers a retry of the same request with the first receipt', async () => {
    const requests = new SendToChatRequests(() => 0)
    const send = vi.fn(async () => ({ messageId: 'm', to: 't', warnings: [] }))
    const key = { from: SENDER, requestId: 'req-00000001' }
    await requests.run(key, send)
    await requests.run(key, send)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('sends again after a refusal that applied nothing', async () => {
    const requests = new SendToChatRequests(() => 0)
    const key = { from: SENDER, requestId: 'req-00000002' }
    await expect(
      requests.run(key, async () => {
        throw new OrchestrationError('invalid_argument', 'no', { effectsApplied: false })
      })
    ).rejects.toThrow()
    const send = vi.fn(async () => ({ messageId: 'm', to: 't', warnings: [] }))
    await requests.run(key, send)
    expect(send).toHaveBeenCalledTimes(1)
  })
})

describe('sendToChatMail limits', () => {
  it('refuses past the limit with the recipient name, sending nothing', async () => {
    const { ChatSendLimits } = await import('./chat-send-limits')
    const limits = new ChatSendLimits([{ limit: 1, windowMs: 60_000 }], () => 0)
    const audit = vi.fn()
    const d = deps({ limits, audit })
    await sendToChatMail(request({ toLabel: 'maestro' }), d)
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'sender', path: 'send-to-chat', length: 24 })
    )
    expect(JSON.stringify(audit.mock.calls)).not.toContain('Is the API change ready?')
    const refusal = await sendToChatMail(request({ toLabel: 'maestro' }), d).catch(
      (error: unknown) => error
    )
    expect(refusal).toBeInstanceOf(OrchestrationError)
    expect(refusal).toMatchObject({
      code: 'rate_limited',
      message: 'Too many messages to maestro; try again in 1 min. Nothing was sent.',
      data: { effectsApplied: false }
    })
    expect(d.send).toHaveBeenCalledTimes(1)
  })
})
