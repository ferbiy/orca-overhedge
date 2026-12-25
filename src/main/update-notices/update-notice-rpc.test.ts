import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { createOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import { ORCHESTRATION_PERSON_APPROVALS_CLIENT_CAPABILITY } from '../../shared/orchestration/orchestration-runtime-capabilities'
import { desktopRuntimeCaller } from '../ipc/runtime-client/desktop-renderer-runtime-capabilities'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { RpcContext } from '../runtime/rpc/core'
import { UPDATE_NOTICE_METHODS } from './update-notice-rpc'

const start = vi.hoisted(() => vi.fn())
// The real service needs an app's data folder; who may reach it is what is checked here.
vi.mock('./update-notice-service', () => ({
  updateNoticeService: () => ({ runs: { start }, publish: async () => {} })
}))

const PARAMS = { id: 'acme-tools', available: '2', command: ['acme', 'update'] }

it('starts an update only for a person in a window that owns the host', async () => {
  const runtime = new OrcaRuntimeService()
  start.mockResolvedValue({ ok: true, runId: 'r' })
  const method = UPDATE_NOTICE_METHODS.find(({ name }) => name === 'updateNotices.start')!
  const call = (ctx: RpcContext): unknown => Reflect.apply(method.handler, undefined, [PARAMS, ctx])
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
  }
  expect(start).not.toHaveBeenCalled()
  expect(await call(owner)).toEqual({ ok: true, runId: 'r' })
  expect(await call(paired)).toEqual({ ok: true, runId: 'r' })
})
