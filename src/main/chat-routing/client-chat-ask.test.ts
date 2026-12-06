// Overhedge: server → Mac chat delivery, the server's side: the `to` check, the roster the desktop
// names on its pulls, the queue while it is away, the 24 h expiry and the old-desktop refusal.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { PeerMailItem } from '../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import { ORCHESTRATION_CONTRACT_VERSION } from '../../shared/orchestration/orchestration-runtime-capabilities'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { RpcDispatcher } from '../runtime/rpc/dispatcher'
import { ORCHESTRATION_METHODS } from '../runtime/rpc/methods/orchestration/orchestration'
import { clientChatRosterOf } from '../../shared/chat-routing/client-chat-roster-contract'
import { expireClientChatAsks } from './client-chat-ask'
import { clientChatDirectoryHosts } from './client-chat-directory'
import { memoryOverhedgeGrantStore, setOverhedgeGrantStoreForTests } from './overhedge-grants'

const ASKER_PANE = 'tab_s:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const CLIENT = { pairedDeviceId: 'device_a', authenticatedCallerFingerprint: 'fp_a' }
const MAC_CHAT = 'orca_session_id:macchat-0001'

const Pulled = z.object({ items: z.array(PeerMailItem) })

const chatRow = (address: string, userName: string) => ({
  address,
  kind: 'chat',
  agent: 'claude',
  state: 'waiting',
  workspace: 'notes',
  title: userName,
  userName,
  updatedAt: 1
})

describe('server → Mac chat mail over --on-client', () => {
  let dir: string
  let db: OrchestrationDb
  let runtime: OrcaRuntimeService
  let dispatcher: RpcDispatcher
  let count = 0

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-client-chat-ask-'))
    db = new OrchestrationDb(join(dir, 'server.db'))
    runtime = new OrcaRuntimeService(null)
    vi.spyOn(runtime, 'readMachineName').mockReturnValue('orca-ide')
    vi.spyOn(runtime, 'getTerminalHandleForPaneKey').mockReturnValue(null)
    vi.spyOn(runtime, 'getLiveTerminalPaneKey').mockImplementation((handle) =>
      handle === 'term_s' ? ASKER_PANE : null
    )
    vi.spyOn(runtime, 'getTerminalPaneKey').mockImplementation((handle) =>
      handle === 'term_s' ? ASKER_PANE : null
    )
    runtime.setOrchestrationDb(db)
    dispatcher = new RpcDispatcher({ runtime, methods: ORCHESTRATION_METHODS })
    // The server's chat route as it will be once the feature returns (hidden since 1.4.291).
    setOverhedgeGrantStoreForTests(memoryOverhedgeGrantStore())
  })

  afterEach(() => {
    setOverhedgeGrantStoreForTests(null)
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  function local(method: string, params: Record<string, unknown>) {
    count += 1
    return dispatcher.dispatch({
      id: `${method}_${count}`,
      authToken: 'local',
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationRequestId: `request_${count}`,
      method,
      params
    })
  }

  function fromClient(method: string, params: Record<string, unknown>, signal?: AbortSignal) {
    count += 1
    return dispatcher.dispatch(
      {
        id: `${method}_${count}`,
        authToken: 'client-token',
        orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
        method,
        params
      },
      {
        clientKind: 'runtime',
        pairedDeviceId: CLIENT.pairedDeviceId,
        authenticatedCallerFingerprint: CLIENT.authenticatedCallerFingerprint,
        signal
      }
    )
  }

  /** The desktop pulls; `chats` as a desktop of this build sends it, or omitted (an older one). */
  async function pull(chats?: unknown, signal?: AbortSignal) {
    const response = await fromClient(
      'orchestration.peerMailPull',
      {
        waitMs: 0,
        clientAsks: {
          session: 'session_1',
          installationId: 'install_a',
          name: "Alice's Mac",
          ...(chats !== undefined ? { chats } : {})
        }
      },
      signal
    )
    if (!response.ok) {
      throw new Error(JSON.stringify(response))
    }
    return Pulled.parse(response.result)
  }

  const allowedRoster = () =>
    clientChatRosterOf(true, [
      {
        address: MAC_CHAT,
        kind: 'chat',
        agent: 'claude',
        state: 'waiting',
        workspace: 'notes',
        title: 'Release Notes',
        userName: 'Release Notes',
        updatedAt: 5
      }
    ])

  async function goAway() {
    const gone = new AbortController()
    gone.abort()
    await pull(allowedRoster(), gone.signal).catch(() => undefined)
  }

  const send = (params: Record<string, unknown> = {}) =>
    local('orchestration.send', {
      from: 'term_s',
      onClient: 'install_a',
      to: MAC_CHAT,
      subject: 'Release ready?',
      body: 'Are the notes done?',
      ...params
    })

  it('queues mail for an open chat the connected desktop named, as it would for a bot', async () => {
    await pull(allowedRoster())
    const sent = await send({ type: 'question' })
    expect(sent).toMatchObject({
      ok: true,
      result: { client: "Alice's Mac", message: { to: MAC_CHAT } }
    })
    expect(JSON.stringify(sent)).not.toContain('"queued"')

    const { items } = await pull(allowedRoster())
    expect(items).toHaveLength(1)
    expect(items[0]!.kind).toBe('client_ask')
    expect(JSON.parse(items[0]!.payload)).toMatchObject({
      to: MAC_CHAT,
      subject: 'Release ready?',
      body: 'Are the notes done?',
      type: 'question',
      senderLabel: 'term_s on orca-ide'
    })
  })

  it('refuses a desktop whose Orca names no chats (older), and queues nothing', async () => {
    await pull()
    const sent = await send()
    expect(sent).toMatchObject({
      ok: false,
      error: { code: 'invalid_argument' }
    })
    expect(JSON.stringify(sent)).toContain("can't take mail for its chats")
    expect(
      db.listPeerConversationIdsWithPendingReplies('fp_a', 'client:device_a/install_a')
    ).toEqual([])
  })

  it('refuses when a person there has not allowed this server, and names how to allow it', async () => {
    await pull(clientChatRosterOf(false, []))
    const sent = await send()
    expect(sent).toMatchObject({ ok: false, error: { code: 'forbidden' } })
    expect(JSON.stringify(sent)).toContain('Let chats on')
  })

  it('refuses a chat the desktop did not name as open', async () => {
    await pull(allowedRoster())
    const sent = await send({ to: 'orca_session_id:otherchat-0001' })
    expect(sent).toMatchObject({ ok: false, error: { code: 'invalid_argument' } })
    expect(JSON.stringify(sent)).toContain('No open chat orca_session_id:otherchat-0001')
  })

  it('still refuses a mailbox, and names chat addresses as valid targets', async () => {
    await pull(allowedRoster())
    const sent = await send({ to: 'run:abc' })
    expect(sent).toMatchObject({ ok: false, error: { code: 'invalid_argument' } })
    expect(JSON.stringify(sent)).toContain('orca_session_id:<id>')
  })

  it('queues for an away desktop with a reason, and hands it over when it is back', async () => {
    await pull(allowedRoster())
    await goAway()
    // A bot ask still fails at once while it is away: only chat mail waits.
    expect(await send({ to: 'bot:Docs' })).toMatchObject({
      ok: false,
      error: { code: 'remote_runtime_unavailable' }
    })

    const sent = await send()
    expect(sent).toMatchObject({
      ok: true,
      result: { client: "Alice's Mac", queued: { reason: expect.stringContaining('24 hours') } }
    })

    const { items } = await pull(allowedRoster())
    expect(items.map((item) => JSON.parse(item.payload).to)).toEqual([MAC_CHAT])
  })

  it('fails as offline for a desktop this server never heard from', async () => {
    expect(await send()).toMatchObject({
      ok: false,
      error: { code: 'remote_runtime_unavailable' }
    })
  })

  it('drops mail that waited past its lifetime and tells the sender once', async () => {
    await pull(allowedRoster())
    await goAway()
    const sent = await send()
    expect(sent.ok).toBe(true)
    db.db
      .prepare(`UPDATE federation_relay_items SET created_at = datetime('now', '-25 hours')`)
      .run()

    expect(expireClientChatAsks(runtime)).toBe(1)
    expect(expireClientChatAsks(runtime)).toBe(0)
    const told = db.getAllMessagesForHandle('term_s')
    expect(told).toHaveLength(1)
    expect(told[0]).toMatchObject({ subject: 'Not delivered' })
    expect(told[0]!.body).toContain(MAC_CHAT)
    expect((await pull(allowedRoster())).items).toEqual([])
  })

  it('lists the desktop in the chat directory, connected or away', async () => {
    await pull(allowedRoster())
    expect(clientChatDirectoryHosts(runtime)).toMatchObject([
      {
        hostId: 'client:install_a',
        label: "Alice's Mac",
        chats: [{ address: MAC_CHAT, userName: 'Release Notes' }],
        client: { onClient: 'install_a', connected: true, capable: true, allowed: true }
      }
    ])
    await goAway()
    expect(clientChatDirectoryHosts(runtime)[0]?.client?.connected).toBe(false)
  })

  it('keeps the roster of a malformed chats field out without dropping the pull', async () => {
    const { items } = await pull({ allowed: 'yes', rows: 'nope' })
    expect(items).toEqual([])
    expect(clientChatDirectoryHosts(runtime)).toMatchObject([
      { client: { capable: false, allowed: false }, chats: [] }
    ])
    // A row that is no mail address is never kept.
    await pull({ allowed: true, rows: [chatRow('bot:Docs', 'Docs'), chatRow(MAC_CHAT, 'Notes')] })
    expect(clientChatDirectoryHosts(runtime)[0]?.chats.map((chat) => chat.address)).toEqual([
      MAC_CHAT
    ])
  })
})
