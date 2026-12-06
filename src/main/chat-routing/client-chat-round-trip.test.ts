// Overhedge: server → Mac chat delivery end to end, with the real pull loop between a server and a
// desktop (the transport double hands the desktop's calls to the server's dispatcher, as upstream's
// paired-server-asks test does): the person's allowance, the roster round trip, import as the
// chat's own mail, the reply back to the sending chat, and the decline once disallowed.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  ORCHESTRATION_CLIENT_AGENT_ASKS_RUNTIME_CAPABILITY,
  ORCHESTRATION_CONTRACT_VERSION
} from '../../shared/orchestration/orchestration-runtime-capabilities'
import type { RuntimeRpcResponse } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { OrchestrationEnvironmentTransport } from '../runtime/orchestration/federation/environment-transport'
import type { OrchestrationSessionCaller } from '../runtime/orchestration/addressing/orchestration-caller-identity'
import { RpcDispatcher } from '../runtime/rpc/dispatcher'
import type { RpcContext } from '../runtime/rpc/core'
import { ORCHESTRATION_METHODS } from '../runtime/rpc/methods/orchestration/orchestration'
import { ORCHESTRATION_REPLY_METHOD } from '../runtime/rpc/methods/orchestration/messaging/reply-method'
import { SERVER_CHAT_MAIL_METHODS } from '../runtime/rpc/methods/agent-conversations/server-chat-mail-method'
import type * as RecipientRouting from '../runtime/rpc/methods/orchestration/messaging/recipient-routing'
import { clientChatDirectoryHosts } from './client-chat-directory'
import { memoryOverhedgeGrantStore, setOverhedgeGrantStoreForTests } from './overhedge-grants'

vi.mock(
  '../runtime/orchestration/federation/relay/federation-relay-scheduler',
  async (original) => ({
    ...(await original<object>()),
    federationRelayRetryDelayMs: () => 0
  })
)
vi.mock('../runtime/hosts/platform-probe/host-descriptor', async (original) => ({
  ...(await original<object>()),
  getPublishedHostDescriptor: () => ({ installationId: 'install_a' })
}))
vi.mock(
  '../runtime/rpc/methods/orchestration/messaging/recipient-routing',
  async (importOriginal) =>
    (
      await import('../runtime/rpc/methods/orchestration/messaging/bot-recipient.test-fixture')
    ).recipientRoutingMock(await importOriginal<typeof RecipientRouting>())
)
// The desktop's open chats, as `agent.listOpenChats` would read them.
vi.mock('../runtime/rpc/methods/agent-conversations/open-chat-list-method', () => ({
  readLocalOpenChats: async () => [
    {
      address: 'orca_session_id:macchat-0001',
      kind: 'chat',
      agent: 'claude',
      state: 'waiting',
      workspace: 'notes',
      title: 'Release Notes',
      userName: 'Release Notes',
      updatedAt: 1
    }
  ]
}))

// The sending agent is a terminal on the server, the reply's recipient a chat on the desktop.
const ASKER = 'term_s'
const ASKER_PANE = 'tab_s:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MAC_CHAT = 'orca_session_id:macchat-0001'

type Side = { db: OrchestrationDb; runtime: OrcaRuntimeService; dispatcher: RpcDispatcher }

function sessionCaller(address: string): OrchestrationSessionCaller {
  const id = address.slice('orca_session_id:'.length)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double carrying only the fields the code under test reads.
  return {
    address,
    terminalHandle: null,
    paneKey: null,
    orcaSessionId: id,
    sessionId: id,
    workspaceId: 'w'
  } as OrchestrationSessionCaller
}

const PullParams = z.record(z.string(), z.unknown())
const SendReceipt = z.object({ message: z.object({ id: z.string() }) })

describe('a chat on a paired server mailing a chat on this desktop, end to end', () => {
  let dir: string
  let server: Side
  let computer: Side

  const transport: OrchestrationEnvironmentTransport = {
    resolve: () => ({
      environmentId: 'env_s',
      name: 'orca-ide',
      peerFingerprint: 'fingerprint_s',
      homePeerFingerprint: 'fingerprint_a'
    }),
    list: async () => [{ environmentId: 'env_s', name: 'orca-ide' }],
    hasEnvironment: () => true,
    call: async (_selector, method, rawParams) => {
      const pull = method === 'orchestration.peerMailPull' ? PullParams.parse(rawParams) : null
      if (pull) {
        pull.waitMs = Math.min(Number(pull.waitMs ?? 0), 100)
      }
      if (method === 'status.get') {
        const status = server.runtime.getStatus()
        return {
          id: 'status',
          ok: true,
          result: {
            ...status,
            capabilities: [
              ...(status.capabilities ?? []),
              ORCHESTRATION_CLIENT_AGENT_ASKS_RUNTIME_CAPABILITY
            ],
            hostDescriptor: { installationId: 'install_s' }
          },
          _meta: { runtimeId: server.runtime.getRuntimeId() }
        }
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double carrying only the fields the code under test reads.
      return (await server.dispatcher.dispatch(
        {
          id: `from_computer_${method}`,
          authToken: 'computer-token',
          method,
          params: pull ?? rawParams,
          orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION
        },
        {
          authenticatedCallerFingerprint: 'fingerprint_a',
          pairedDeviceId: 'device_a',
          clientKind: 'runtime'
        }
      )) as RuntimeRpcResponse<unknown>
    }
  }

  function openSide(name: string, machine: string, withTransport?: boolean): Side {
    const db = new OrchestrationDb(join(dir, `${name}.db`))
    const runtime = new OrcaRuntimeService(null, undefined, {
      orchestrationEnvironmentTransport: withTransport ? transport : undefined
    })
    vi.spyOn(runtime, 'readMachineName').mockReturnValue(machine)
    vi.spyOn(runtime, 'getTerminalHandleForPaneKey').mockReturnValue(null)
    vi.spyOn(runtime.bots, 'list').mockReturnValue([])
    vi.spyOn(runtime.bots, 'enabled').mockReturnValue(true)
    vi.spyOn(runtime, 'ensureStructuredAgentSessionHost').mockResolvedValue(undefined)
    vi.spyOn(runtime, 'listAutomationRuns').mockReturnValue([])
    vi.spyOn(runtime, 'getLiveTerminalPaneKey').mockImplementation((handle) =>
      handle === ASKER ? ASKER_PANE : null
    )
    vi.spyOn(runtime, 'getTerminalPaneKey').mockImplementation((handle) =>
      handle === ASKER ? ASKER_PANE : null
    )
    runtime.setOrchestrationDb(db)
    return {
      db,
      runtime,
      dispatcher: new RpcDispatcher({ runtime, methods: ORCHESTRATION_METHODS })
    }
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-client-chat-round-trip-'))
    // The grant store as it will be once the feature returns (hidden since 1.4.291).
    setOverhedgeGrantStoreForTests(memoryOverhedgeGrantStore())
    server = openSide('server', 'orca-ide')
    computer = openSide('computer', "Alice's Mac", true)
  })

  afterEach(() => {
    setOverhedgeGrantStoreForTests(null)
    computer.runtime.stopOrchestrationFederationRelay()
    server.runtime.stopOrchestrationFederationRelay()
    computer.db.close()
    server.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  let calls = 0
  /** A chat-mail allowance call on the desktop, from a person in its window unless `asAgent`. */
  async function setAllowed(allowed: boolean, asAgent = false) {
    calls += 1
    return await new RpcDispatcher({
      runtime: computer.runtime,
      methods: SERVER_CHAT_MAIL_METHODS
    }).dispatch(
      {
        id: `allow_${calls}`,
        authToken: 'local',
        method: 'agent.setServerChatMail',
        params: { environmentId: 'env_s', allowed }
      },
      asAgent ? {} : { caller: { kind: 'desktop' } }
    )
  }

  let sends = 0
  /** The server chat's agent sends, as its `orca orchestration send --on-client` would. */
  async function send(params: Record<string, unknown> = {}) {
    sends += 1
    return await server.dispatcher.dispatch({
      id: `send_${sends}`,
      authToken: 'local',
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationRequestId: `request_${sends}`,
      method: 'orchestration.send',
      params: {
        from: ASKER,
        onClient: 'install_a',
        to: MAC_CHAT,
        subject: 'Release ready?',
        body: 'Are the notes done?',
        type: 'question',
        ...params
      }
    })
  }

  const rosterOnServer = () => clientChatDirectoryHosts(server.runtime)[0]

  it('only a person may allow it; an agent is refused and nothing is announced', async () => {
    expect(await setAllowed(true, true)).toMatchObject({
      ok: false,
      error: { code: 'approval_requires_person' }
    })
    expect(rosterOnServer()).toBeUndefined()
  })

  // Returns with the fork's grant table (option (a)): since 1.4.291 the pull loop keeps a paired
  // server only for upstream's reasons (PAIRED_SERVER_ASK_WANTS_SQL), so the grant needs its own.
  // ast-grep-ignore: test-skip-needs-quarantine -- hidden since 1.4.291; returns with option (a)
  it.skip("announces the chats once allowed, delivers mail as the chat's own, and carries the reply back", async () => {
    expect(await setAllowed(true)).toMatchObject({ ok: true, result: { allowed: true } })
    await vi.waitFor(() =>
      expect(rosterOnServer()).toMatchObject({
        label: "Alice's Mac",
        client: { connected: true, allowed: true },
        chats: [{ address: MAC_CHAT, userName: 'Release Notes' }]
      })
    )

    const response = await send()
    expect(response).toMatchObject({
      ok: true,
      result: { client: "Alice's Mac", message: { to: MAC_CHAT } }
    })
    const sent = SendReceipt.parse(response.ok ? response.result : null)

    await vi.waitFor(() => expect(computer.db.getUnreadMessages(MAC_CHAT)).toHaveLength(1))
    const [mail] = computer.db.getUnreadMessages(MAC_CHAT)
    expect(mail).toMatchObject({
      id: sent.message.id,
      subject: 'Release ready?',
      body: 'Are the notes done?',
      type: 'question'
    })
    // The recipient sees who wrote it: the sending chat and its server.
    expect(mail!.from_handle).toContain('orca-ide')

    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double carrying only the fields the code under test reads.
    await ORCHESTRATION_REPLY_METHOD.handler({ id: sent.message.id, body: 'Yes, merged.' }, {
      runtime: computer.runtime,
      orchestrationCaller: sessionCaller(MAC_CHAT)
    } as RpcContext)
    await vi.waitFor(() => expect(server.db.getUnreadMessages(ASKER)).toHaveLength(1))
    expect(server.db.getUnreadMessages(ASKER)[0]).toMatchObject({ body: 'Yes, merged.' })
  })

  // Returns with the fork's grant table (option (a)): since 1.4.291 the pull loop keeps a paired
  // server only for upstream's reasons (PAIRED_SERVER_ASK_WANTS_SQL), so the grant needs its own.
  // ast-grep-ignore: test-skip-needs-quarantine -- hidden since 1.4.291; returns with option (a)
  it.skip('stops announcing once a person turns it off, and the server refuses before sending', async () => {
    await setAllowed(true)
    await vi.waitFor(() => expect(rosterOnServer()?.chats).toHaveLength(1))
    await setAllowed(false)
    await vi.waitFor(() => expect(rosterOnServer()?.client?.allowed).toBe(false))
    expect(rosterOnServer()?.chats).toEqual([])
    expect(await send()).toMatchObject({ ok: false, error: { code: 'forbidden' } })
  })
})
