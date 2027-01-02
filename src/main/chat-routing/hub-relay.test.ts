import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
  type MockInstance
} from 'vitest'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { generateId } from '../runtime/orchestration/db/generated-id'
import {
  getPairedServerAccess,
  getPairedServerAsk
} from '../runtime/orchestration/db/federation/paired-server-asks-store'
import type { PairedServerAsks } from '../runtime/orchestration/federation/paired-server-asks/paired-server-asks-pull'
import { admitPairedServerAsks } from '../runtime/orchestration/federation/paired-server-asks/paired-server-ask-admission'
import { setPairedServerAgentAccess } from '../runtime/orchestration/federation/paired-server-asks/paired-server-ask-decisions'
import {
  ORCHESTRATION_PEER_MAIL_RUNTIME_CAPABILITY,
  ORCHESTRATION_PEER_MAIL_TYPES_RUNTIME_CAPABILITY
} from '#shared/orchestration/orchestration-runtime-capabilities'
import {
  forwardHubRelayReply,
  forwardHubRelayRow,
  importHubRelayAsk,
  type HubRelayDeps
} from './hub-relay'
import { HIDDEN_STORE, overhedgeGrants, setOverhedgeGrantStoreForTests } from './overhedge-grants'
import { getHubRelayCard } from './hub-relay-card-store'
import { decideHubRelayCard, hubRelayCardView } from './hub-relay-cards'

// The (A -> B) grant, in the fork's grant table.
function allowServer(
  db: OrchestrationDb,
  grant: { serverKey: string; botId: string; environmentId: string }
): void {
  overhedgeGrants().set(db, {
    serverKey: grant.serverKey,
    environmentId: grant.environmentId,
    grantId: grant.botId,
    allowed: true
  })
}

const ASK_ID = 'msg_relay_0001'

describe('desktop hub relay', () => {
  let dir: string
  let db: OrchestrationDb
  let runtime: OrcaRuntimeService
  let call: MockInstance
  let conversationId: string
  let deps: HubRelayDeps & { audit: Mock<HubRelayDeps['audit']> }
  let bOnline: boolean

  const asks: PairedServerAsks = {
    environmentId: 'env_a',
    serverName: 'server-a',
    serverKey: 'key_a',
    pairing: 'pair_a',
    wire: { session: 'session_1', installationId: 'install_mac', name: "Alice's Mac" }
  }

  function ask(to: string, extra: Record<string, unknown> = {}) {
    return {
      conversationId,
      messageId: ASK_ID,
      kind: 'client_ask',
      payload: JSON.stringify({
        to,
        senderLabel: 'term_x on server-a',
        subject: 'Build',
        body: 'Is it green?',
        type: 'question',
        rootSession: 'orca_session_id:root-1',
        ...extra
      })
    }
  }

  function declined(): string | null {
    const item = db.relayAcks
      .listPendingFederationRelay(conversationId, 'to_home', 10)
      .find((row) => row.message_id === `${ASK_ID}_declined`)
    return item ? String(JSON.parse(item.payload).body) : null
  }

  function delivered() {
    return call.mock.calls.filter(([, method]) => method === 'orchestration.peerMailDeliver')
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'overhedge-hub-relay-'))
    db = new OrchestrationDb(join(dir, 'hub.db'))
    runtime = new OrcaRuntimeService(null)
    bOnline = true
    vi.spyOn(runtime.parts.host, 'readMachineName').mockReturnValue("Alice's Mac")
    vi.spyOn(runtime.parts.bots.records, 'list').mockReturnValue([])
    vi.spyOn(runtime.parts.mail, 'ensureOrchestrationPeerMailRelay').mockImplementation(() => {})
    vi.spyOn(runtime.parts.orchestration, 'resolveOrchestrationWorkerServer').mockImplementation(
      async (selector) => {
        if (selector === 'build-b' || selector === 'env_b') {
          return { environmentId: 'env_b', name: 'build-b', peerFingerprint: 'fp_b' }
        }
        if (selector === 'server-a' || selector === 'env_a') {
          return { environmentId: 'env_a', name: 'server-a', peerFingerprint: 'fp_a' }
        }
        throw new Error(`no server ${selector}`)
      }
    )
    call = vi
      .spyOn(runtime.parts.orchestration, 'callOrchestrationWorkerServer')
      .mockImplementation(async (_environmentId, method) => {
        if (!bOnline) {
          throw new Error('connect ECONNREFUSED')
        }
        return method === 'status.get'
          ? {
              capabilities: [
                ORCHESTRATION_PEER_MAIL_RUNTIME_CAPABILITY,
                ORCHESTRATION_PEER_MAIL_TYPES_RUNTIME_CAPABILITY
              ]
            }
          : {}
      })
    runtime.parts.crew.setOrchestrationDb(db)
    conversationId = generateId('peerconv')
    deps = {
      limits: { check: () => ({ ok: true }), record: vi.fn() },
      audit: vi.fn<HubRelayDeps['audit']>(),
      now: () => 1_000
    }
  })

  afterEach(() => {
    setOverhedgeGrantStoreForTests(null)
    db.close()
    rmSync(dir, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('while hidden (as on build 60), declines every relay to its asker and holds nothing', async () => {
    setOverhedgeGrantStoreForTests(HIDDEN_STORE)
    expect(await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1'), deps)).toBe(
      true
    )
    expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined()
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'relay_hidden' }))
    expect(call).not.toHaveBeenCalled()
  })

  it('leaves anything that is not a hub relay to upstream', async () => {
    expect(await importHubRelayAsk(runtime, db, asks, ask('bot:docs'), deps)).toBe(false)
    expect(
      await importHubRelayAsk(
        runtime,
        db,
        asks,
        { ...ask('hub-relay:build-b/term_1'), kind: 'client_reply' },
        deps
      )
    ).toBe(false)
    expect(await importHubRelayAsk(runtime, db, null, ask('hub-relay:build-b/term_1'), deps)).toBe(
      false
    )
  })

  it('without a grant, waits for a person: a card in the asking chat, nothing forwarded', async () => {
    expect(
      await importHubRelayAsk(
        runtime,
        db,
        asks,
        ask('hub-relay:build-b/orca_session_id:target-1'),
        deps
      )
    ).toBe(true)
    // Our own card, never a row of upstream's per-server prompt.
    expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined()
    const row = getHubRelayCard(db, ASK_ID)
    expect(row).toMatchObject({
      server_key: 'key_a',
      target_environment_id: 'env_b',
      environment_id: 'env_a',
      root_session: 'orca_session_id:root-1'
    })
    expect(hubRelayCardView(row!, 'server-a')).toMatchObject({
      messageId: ASK_ID,
      serverName: 'server-a',
      from: 'term_x on server-a',
      target: 'orca_session_id:target-1',
      targetServerName: 'build-b',
      subject: 'Build'
    })
    expect(delivered()).toHaveLength(0)
    expect(deps.audit).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'hub', outcome: 'awaiting-approval', length: 12 })
    )
    // A replayed pull changes nothing.
    expect(
      await importHubRelayAsk(
        runtime,
        db,
        asks,
        ask('hub-relay:build-b/orca_session_id:target-1'),
        deps
      )
    ).toBe(true)
    expect(deps.audit).toHaveBeenCalledTimes(1)
  })

  it('a person allowing the card forwards it to B under its own conversation', async () => {
    await importHubRelayAsk(
      runtime,
      db,
      asks,
      ask('hub-relay:build-b/orca_session_id:target-1'),
      deps
    )
    expect(await decideHubRelayCard(runtime, ASK_ID, 'always')).toBe(true)
    expect(getHubRelayCard(db, ASK_ID)).toBeUndefined()
    await vi.waitFor(() => expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined())
    expect(delivered()).toHaveLength(1)
    // Answered: a second answer finds nothing.
    expect(await decideHubRelayCard(runtime, ASK_ID, 'deny')).toBe(false)
    // "Always allow" is the (A → B) grant only: A's agents still can't message bots here.
    expect(overhedgeGrants().isAllowed(db, 'key_a', 'hub-relay:env_b')).toBe(true)
    expect(overhedgeGrants().isAllowed(db, 'key_a', 'hub-relay:env_c')).toBe(false)
    expect(getPairedServerAccess(db, 'key_a')).toBeNull()
    // The next ask from A to B is admitted with no card.
    const next = { ...ask('hub-relay:build-b/term_2'), messageId: 'msg_relay_0002' }
    await importHubRelayAsk(runtime, db, asks, next, deps)
    expect(getHubRelayCard(db, 'msg_relay_0002')).toBeUndefined()
    expect(getPairedServerAsk(db, 'msg_relay_0002')?.state).toBe('admit')
  })

  it('Allow once forwards that one relay and keeps no grant', async () => {
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1'), deps)
    expect(await decideHubRelayCard(runtime, ASK_ID, 'once')).toBe(true)
    await vi.waitFor(() => expect(delivered()).toHaveLength(1))
    expect(overhedgeGrants().isAllowed(db, 'key_a', 'hub-relay:env_b')).toBe(false)

    // No grant: the next relay from A to B asks again.
    const next = { ...ask('hub-relay:build-b/term_1'), messageId: 'msg_relay_0002' }
    await importHubRelayAsk(runtime, db, asks, next, deps)
    expect(getHubRelayCard(db, 'msg_relay_0002')).toBeDefined()
  })

  it('Deny declines to the asker on the reply route and forwards nothing', async () => {
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1'), deps)
    expect(await decideHubRelayCard(runtime, ASK_ID, 'deny')).toBe(true)
    expect(getHubRelayCard(db, ASK_ID)).toBeUndefined()
    expect(declined()).toBe(
      "Declined on Alice's Mac: a person there did not allow this relay. Nothing was sent."
    )
    expect(delivered()).toHaveLength(0)
  })

  it("stays out of upstream's per-server prompt: allowing A's agents admits no relay", async () => {
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1'), deps)
    vi.spyOn(runtime.parts.orchestration, 'isOrchestrationEnvironmentPaired').mockResolvedValue(
      true
    )
    expect(
      await setPairedServerAgentAccess(
        runtime,
        { serverKey: 'key_a', environmentId: 'env_a' },
        true
      )
    ).toBe(true)
    expect(getHubRelayCard(db, ASK_ID)).toBeDefined()
    expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined()
    expect(delivered()).toHaveLength(0)
  })

  it("with the (A → B) grant, admits and forwards with A's message id", async () => {
    allowServer(db, { serverKey: 'key_a', botId: 'hub-relay:env_b', environmentId: 'env_a' })
    await importHubRelayAsk(
      runtime,
      db,
      asks,
      ask('hub-relay:build-b/orca_session_id:target-1'),
      deps
    )
    expect(getPairedServerAsk(db, ASK_ID)?.state).toBe('admit')
    await admitPairedServerAsks(runtime, 'env_a')
    const [deliver] = delivered()
    expect(deliver?.[0]).toBe('env_b')
    expect(deliver?.[2]).toMatchObject({
      messageId: ASK_ID,
      to: 'orca_session_id:target-1',
      senderLabel: "term_x on server-a via Alice's Mac",
      subject: 'Build',
      body: 'Is it green?',
      type: 'question'
    })
    expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined()
    expect(declined()).toBeNull()
    const hubConversation = db.peerMail.getPeerMailConversation(
      String(Object(deliver?.[2]).conversationId)
    )
    expect(hubConversation).toMatchObject({
      role: 'home',
      environment_id: 'env_b',
      local_party: `hub-relay:${conversationId}`
    })
  })

  it('never re-relays a relayed item', async () => {
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/hub-relay:c/term_1'), deps)
    expect(declined()).toMatch(/^Declined on Alice's Mac: A relayed message is never relayed again/)
    expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined()
  })

  it('refuses past the send limit with its text', async () => {
    deps.limits.check = () => ({
      ok: false,
      code: 'rate_limited',
      message: 'Too many messages to term_1 on build-b; try again in 4 min. Nothing was sent.'
    })
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1'), deps)
    expect(declined()).toBe(
      "Declined on Alice's Mac: Too many messages to term_1 on build-b; try again in 4 min. Nothing was sent."
    )
  })

  it('refuses an unknown server, the sending server itself, and an expired send', async () => {
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:nowhere/term_1'), deps)
    expect(declined()).toMatch(/nowhere is not a server this computer is paired with/)

    conversationId = generateId('peerconv')
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:server-a/term_1'), deps)
    expect(declined()).toMatch(/server-a is the server the message came from/)

    conversationId = generateId('peerconv')
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1;until=999'), deps)
    expect(declined()).toMatch(/expired/)
  })

  it('a queued send waits for B; one that must go now is refused when B is unreachable', async () => {
    allowServer(db, { serverKey: 'key_a', botId: 'hub-relay:env_b', environmentId: 'env_a' })
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1;until=5000'), deps)
    bOnline = false
    await forwardHubRelayRow(runtime, getPairedServerAsk(db, ASK_ID)!, deps)
    expect(getPairedServerAsk(db, ASK_ID)?.state).toBe('admit')
    expect(declined()).toBeNull()
    // Past its TTL it is declined as expired.
    deps.now = () => 6_000
    await forwardHubRelayRow(runtime, getPairedServerAsk(db, ASK_ID)!, deps)
    expect(getPairedServerAsk(db, ASK_ID)).toBeUndefined()
    expect(declined()).toMatch(/expired/)

    conversationId = generateId('peerconv')
    deps.now = () => 1_000
    await importHubRelayAsk(runtime, db, asks, ask('hub-relay:build-b/term_1'), deps)
    await forwardHubRelayRow(runtime, getPairedServerAsk(db, ASK_ID)!, deps)
    expect(declined()).toMatch(/build-b is not reachable from Alice's Mac right now/)
  })

  it("returns B's reply to A on A's conversation, and nothing else", async () => {
    allowServer(db, { serverKey: 'key_a', botId: 'hub-relay:env_b', environmentId: 'env_a' })
    await importHubRelayAsk(
      runtime,
      db,
      asks,
      ask('hub-relay:build-b/orca_session_id:target-1'),
      deps
    )
    await forwardHubRelayRow(runtime, getPairedServerAsk(db, ASK_ID)!, deps)
    const hubConversationId = String(Object(delivered()[0]?.[2]).conversationId)
    const reply = {
      conversationId: hubConversationId,
      messageId: 'msg_reply_0001',
      kind: 'peer_mail',
      payload: JSON.stringify({
        senderLabel: 'orca_session_id:target-1 on build-b',
        fromAddress: 'orca_session_id:target-1',
        subject: 'Re: Build',
        body: 'Green.',
        threadId: ASK_ID,
        replyTo: ASK_ID
      })
    }
    expect(forwardHubRelayReply(runtime, db, 'env_c', reply, deps)).toBe(false)
    expect(forwardHubRelayReply(runtime, db, 'env_b', reply, deps)).toBe(true)
    const returned = db.relayAcks
      .listPendingFederationRelay(conversationId, 'to_home', 10)
      .find((row) => row.message_id === 'msg_reply_0001')
    expect(JSON.parse(String(returned?.payload))).toMatchObject({
      senderLabel: "orca_session_id:target-1 on build-b via Alice's Mac",
      body: 'Green.',
      replyTo: ASK_ID
    })
    expect(
      forwardHubRelayReply(
        runtime,
        db,
        'env_b',
        { ...reply, conversationId: generateId('peerconv') },
        deps
      )
    ).toBe(false)
  })
})
