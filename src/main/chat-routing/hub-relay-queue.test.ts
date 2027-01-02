import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { expireQueuedHubRelays, listExpiredHubRelays } from './hub-relay-queue'

describe('queued hub relays on the sending server', () => {
  let dir: string
  let db: OrchestrationDb
  let runtime: OrcaRuntimeService
  let conversationId: string

  function queue(messageId: string, to: string): void {
    db.relayQueue.enqueueFederationRelay({
      dispatchId: conversationId,
      direction: 'to_worker',
      kind: 'client_ask',
      messageId,
      payload: JSON.stringify({
        to,
        senderLabel: 'term_x on server-a',
        subject: 'Build',
        body: 'Is it green?',
        type: 'question',
        rootSession: 'term_x'
      })
    })
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'overhedge-hub-relay-queue-'))
    db = new OrchestrationDb(join(dir, 'server.db'))
    runtime = new OrcaRuntimeService(null)
    vi.spyOn(runtime.parts.host, 'readMachineName').mockReturnValue('server-a')
    runtime.parts.crew.setOrchestrationDb(db)
    conversationId = db.peerMail.openHomePeerMailConversation({
      environmentId: 'client:device_1/install_1',
      peerFingerprint: 'pair_mac',
      localParty: 'term_x',
      localPaneKey: null
    }).conversation_id
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('takes only queued relays past their TTL off the queue, and tells the asker once', () => {
    const notify = vi.spyOn(runtime.parts.mail, 'notifyMessageArrived').mockImplementation(() => {})
    queue('msg_expired_01', 'hub-relay:build-b/term_1;until=1000')
    queue('msg_waiting_01', 'hub-relay:build-b/term_1;until=9000')
    queue('msg_now_00001', 'hub-relay:build-b/term_1')
    queue('msg_bot_00001', 'bot:docs')

    expect(listExpiredHubRelays(db, 5_000).map((row) => row.message_id)).toEqual(['msg_expired_01'])
    expect(expireQueuedHubRelays(runtime, 5_000)).toBe(1)
    // A second sweep finds nothing: the item was acknowledged and the notice stored once.
    expect(expireQueuedHubRelays(runtime, 5_000)).toBe(0)

    const pending = db.relayAcks
      .listPendingFederationRelay(conversationId, 'to_worker', 10)
      .map((row) => row.message_id)
    expect(pending).toEqual(['msg_waiting_01', 'msg_now_00001', 'msg_bot_00001'])
    const notice = db.peerMail.getPeerMailMessage('msg_expired_01_expired')
    expect(notice).toBeDefined()
    expect(notify).toHaveBeenCalledTimes(1)
  })
})
