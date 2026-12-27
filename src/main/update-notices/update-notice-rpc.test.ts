import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { createOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import { ORCHESTRATION_PERSON_APPROVALS_CLIENT_CAPABILITY } from '../../shared/orchestration/orchestration-runtime-capabilities'
import { desktopRuntimeCaller } from '../ipc/runtime-client/desktop-renderer-runtime-capabilities'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { RpcContext } from '../runtime/rpc/core'
import { UPDATE_NOTICE_METHODS } from './update-notice-rpc'

const start = vi.hoisted(() => vi.fn())
const choose = vi.hoisted(() => vi.fn())
// The real service needs an app's data folder; who may reach it is what is checked here.
vi.mock('./update-notice-service', () => ({
  updateNoticeService: () => ({ runs: { start, choose }, publish: async () => {} })
}))

const CHOICE = { id: 'acme-tools', runId: '00000000-0000-4000-8000-000000000001', input: 'now' }
const PARAMS = { id: 'acme-tools', available: '2', command: ['acme', 'update'] }

it('starts or answers an update only for a person in a window that owns the host', async () => {
  const runtime = new OrcaRuntimeService()
  start.mockResolvedValue({ ok: true, runId: 'r' })
  const method = UPDATE_NOTICE_METHODS.find(({ name }) => name === 'updateNotices.start')!
  const call = (ctx: RpcContext): unknown => Reflect.apply(method.handler, undefined, [PARAMS, ctx])
  choose.mockResolvedValue(true)
  const chooseMethod = UPDATE_NOTICE_METHODS.find(({ name }) => name === 'updateNotices.choose')!
  const answer = (ctx: RpcContext): unknown =>
    Reflect.apply(chooseMethod.handler, undefined, [CHOICE, ctx])
  const owner: RpcContext = { runtime, ...desktopRuntimeCaller('updateNotices.start') }
  const paired: RpcContext = {
    runtime,
    caller: { kind: 'paired-device', deviceId: 'd' },
    callerScope: { kind: 'runtime-paired', grants: [] },
    clientCapabilities: [ORCHESTRATION_PERSON_APPROVALS_CLIENT_CAPABILITY]
  }
  const sessionId = createOrcaSessionId(randomUUID)
  const refused: RpcContext[] = [
    { ...owner, caller: { kind: 'local-cli' } },
    { ...owner, plugin: { key: 'p', name: 'plugin' } },
    { ...owner, callerScope: undefined },
    { ...owner, callerScope: { kind: 'bot-share', botId: 'b', accountId: 'a', viewedBy: 'owner' } },
    { ...paired, caller: { kind: 'paired-device', deviceId: 'd', agent: true } },
    { ...paired, callerScope: { kind: 'runtime-paired', grants: [], browser: true } },
    { ...paired, clientKind: 'mobile' },
    { ...paired, clientCapabilities: [] },
    {
      ...paired,
      orchestrationCaller: {
        address: 'a',
        terminalHandle: null,
        paneKey: null,
        sessionId,
        orcaSessionId: sessionId,
        workspaceId: 'w'
      }
    }
  ]
  for (const ctx of refused) {
    expect(await call(ctx)).toMatchObject({ ok: false, reason: 'person-only' })
    expect(await answer(ctx)).toEqual({ sent: false })
  }
  expect(start).not.toHaveBeenCalled()
  expect(choose).not.toHaveBeenCalled()
  expect(await call(owner)).toEqual({ ok: true, runId: 'r' })
  expect(await call(paired)).toEqual({ ok: true, runId: 'r' })
  expect(await answer({ ...owner, ...desktopRuntimeCaller('updateNotices.choose') })).toEqual({
    sent: true
  })
  expect(await answer(paired)).toEqual({ sent: true })
})
