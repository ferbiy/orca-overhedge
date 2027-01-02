// Overhedge: the host side of `orca chat send` run outside any Orca chat or terminal (deploy.sh's
// restart notices): `orchestration.send` with no `from` delivers the status to the chat.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ORCHESTRATION_CONTRACT_VERSION } from '#shared/orchestration/orchestration-runtime-capabilities'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { RpcDispatcher } from '../runtime/rpc/dispatcher'
import { ORCHESTRATION_METHODS } from '../runtime/rpc/methods/orchestration/orchestration'

const LEAD_PANE = 'tab_l:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

describe('a chat send with no sender (a script on the host)', () => {
  let dir: string
  let db: OrchestrationDb
  let runtime: OrcaRuntimeService
  let dispatcher: RpcDispatcher

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-chat-send-no-sender-'))
    db = new OrchestrationDb(join(dir, 'host.db'))
    runtime = new OrcaRuntimeService(null)
    vi.spyOn(runtime.parts.host, 'readMachineName').mockReturnValue('orca-ide')
    vi.spyOn(runtime.parts.records, 'getTerminalHandleForPaneKey').mockReturnValue(null)
    vi.spyOn(runtime.parts.records, 'getLiveTerminalPaneKey').mockImplementation((handle) =>
      handle === 'term_lead' ? LEAD_PANE : null
    )
    vi.spyOn(runtime.parts.records, 'getTerminalPaneKey').mockImplementation((handle) =>
      handle === 'term_lead' ? LEAD_PANE : null
    )
    runtime.parts.crew.setOrchestrationDb(db)
    dispatcher = new RpcDispatcher({ runtime, methods: ORCHESTRATION_METHODS })
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('is delivered to the chat', async () => {
    const response = await dispatcher.dispatch({
      id: 'send_1',
      authToken: 'local',
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationRequestId: 'request_1',
      method: 'orchestration.send',
      params: {
        to: 'term_lead',
        subject: 'Orca restarted (build 61)',
        body: 'Orca restarted for build 61; your timers/loops are gone, re-arm them.',
        type: 'status'
      }
    })
    expect(response).toMatchObject({ ok: true })
    expect(db.inbox.getUnreadMessages('term_lead')).toEqual([
      expect.objectContaining({ subject: 'Orca restarted (build 61)', type: 'status' })
    ])
  })
})
