// Overhedge: `orca chat send` picks the transport, sends nothing it can't route, and dry-runs.
import { describe, expect, it } from 'vitest'
import type { ChatDirectory } from '../../shared/chat-routing/chat-directory-contracts'
import {
  ChatSendRefusal,
  formatChatSendReceipt,
  runChatSend,
  type ChatSendDeps,
  type ChatSendMail,
  type ChatSendRequest
} from './chat-send'
import { chatListView, formatChatList } from './chat-list'

const DIRECTORY: ChatDirectory = {
  hosts: [
    {
      hostId: 'local',
      label: 'mac',
      chats: [
        {
          address: 'orca_session_id:local-0001',
          kind: 'chat',
          agent: 'claude',
          state: 'waiting',
          workspace: 'notes',
          title: 'Release Notes',
          userName: 'Release Notes',
          updatedAt: 2
        },
        {
          address: 'orca_session_id:local-0002',
          kind: 'chat',
          agent: 'codex',
          state: 'working',
          workspace: 'auth',
          title: 'Fix login',
          updatedAt: 3
        }
      ]
    },
    {
      hostId: 'runtime:env-1',
      environmentId: 'env-1',
      label: 'orca-ide',
      selector: 'orca-ide',
      chats: [
        {
          address: 'orca_session_id:remote-0001',
          kind: 'chat',
          agent: 'claude',
          state: 'waiting',
          workspace: 'maestro',
          title: 'MAESTRO',
          userName: 'MAESTRO',
          updatedAt: 1
        }
      ]
    }
  ]
}

function harness(answer: unknown = { message: { id: 'msg_1' } }) {
  const sent: ChatSendMail[] = []
  const reads: boolean[] = []
  const deps: ChatSendDeps = {
    directory: async ({ localOnly }) => {
      reads.push(localOnly)
      return DIRECTORY
    },
    send: async (mail) => {
      sent.push(mail)
      return answer
    }
  }
  return { deps, sent, reads }
}

const request = (extra: Partial<ChatSendRequest>): ChatSendRequest => ({
  to: 'maestro',
  body: 'Build is green',
  type: 'status',
  dryRun: false,
  ...extra
})

describe('runChatSend', () => {
  it('sends to a paired server chat with --on and returns a receipt with the route', async () => {
    const h = harness()
    const receipt = await runChatSend(request({}), h.deps)
    expect(h.sent).toEqual([
      {
        to: 'orca_session_id:remote-0001',
        on: 'orca-ide',
        subject: 'Build is green',
        body: 'Build is green',
        type: 'status'
      }
    ])
    expect(receipt).toMatchObject({
      status: 'delivered',
      messageId: 'msg_1',
      route: { kind: 'paired', on: 'orca-ide', host: 'orca-ide' }
    })
  })

  it('sends to a chat on this host as local mail, without --on', async () => {
    const h = harness()
    await runChatSend(
      request({ to: 'release notes@local', subject: 'Notes', type: 'question' }),
      h.deps
    )
    expect(h.reads).toEqual([true])
    expect(h.sent).toEqual([
      {
        to: 'orca_session_id:local-0001',
        subject: 'Notes',
        body: 'Build is green',
        type: 'question'
      }
    ])
  })

  it('reports a held delivery and its warning', async () => {
    const h = harness({
      message: { id: 'msg_2' },
      warnings: [{ code: 'recipient_delivery_held', message: 'Waits for its turn' }]
    })
    const receipt = await runChatSend(request({}), h.deps)
    expect(receipt).toMatchObject({
      status: 'held',
      messageId: 'msg_2',
      warnings: ['Waits for its turn']
    })
    expect(formatChatSendReceipt(receipt)).toContain('Warning: Waits for its turn')
  })

  it('dry-runs: prints the resolved chat and route and sends nothing', async () => {
    const h = harness()
    const receipt = await runChatSend(request({ dryRun: true }), h.deps)
    expect(h.sent).toEqual([])
    expect(receipt.status).toBe('dry-run')
    expect(formatChatSendReceipt(receipt).split('\n')).toEqual([
      'Would send to "MAESTRO" (maestro · orca-ide · Claude chat): orca_session_id:remote-0001@orca-ide',
      "Route: peer mail through this host's pairing with orca-ide (--on orca-ide)",
      "Same as: orca orchestration send --to orca_session_id:remote-0001 --on orca-ide --type status --subject 'Build is green' --body <message>",
      'Dry run: nothing was sent.'
    ])
  })

  it('notes a match by Orca title', async () => {
    const receipt = await runChatSend(request({ to: 'fix login', dryRun: true }), harness().deps)
    expect(formatChatSendReceipt(receipt)).toContain('matched by its Orca title')
  })

  it('refuses before sending: unknown host, unknown name, bad text', async () => {
    const h = harness()
    await expect(runChatSend(request({ to: 'maestro@macbook' }), h.deps)).rejects.toMatchObject({
      code: 'host_unknown'
    })
    await expect(runChatSend(request({ to: 'nobody' }), h.deps)).rejects.toBeInstanceOf(
      ChatSendRefusal
    )
    await expect(runChatSend(request({ body: '/clear' }), h.deps)).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    await expect(runChatSend(request({ body: 'x'.repeat(4001) }), h.deps)).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    await expect(runChatSend(request({ body: 'hi ‮ there' }), h.deps)).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    expect(h.sent).toEqual([])
  })
})

describe('chat list output', () => {
  it('lists named chats first, with the address --to takes', () => {
    const view = chatListView(DIRECTORY)
    expect(view.hosts[0]!.chats.map((chat) => chat.address)).toEqual([
      'orca_session_id:local-0001',
      'orca_session_id:local-0002'
    ])
    expect(view.hosts[1]).toMatchObject({ thisHost: false, on: 'orca-ide' })
    const text = formatChatList(view)
    expect(text).toContain('mac (this host)\n  Release Notes — notes · Claude chat · waiting')
    expect(text).toContain('(untitled) Fix login')
    expect(text).toContain('orca-ide (paired server, --on orca-ide)')
    expect(text).toContain('    orca_session_id:remote-0001@orca-ide')
  })
})

describe('runChatSend limits and hub relay', () => {
  it('refuses past the host limit and sends nothing', async () => {
    const { deps, sent } = harness()
    const calls: string[] = []
    deps.limit = async (params) => {
      calls.push(`${params.action}:${params.to}@${params.host}`)
      return {
        ok: false,
        code: 'rate_limited',
        message: 'Too many messages to MAESTRO; try again in 3 min. Nothing was sent.'
      }
    }
    await expect(runChatSend(request({}), deps)).rejects.toMatchObject({
      code: 'rate_limited',
      message: 'Too many messages to MAESTRO; try again in 3 min. Nothing was sent.'
    })
    expect(sent).toHaveLength(0)
    expect(calls).toEqual(['check:orca_session_id:remote-0001@env-1'])
  })

  it('counts a send that went, and an older host without limits sends as before', async () => {
    const { deps, sent } = harness()
    const calls: string[] = []
    deps.limit = async (params) => {
      calls.push(params.action)
      return { ok: true }
    }
    await runChatSend(request({}), deps)
    expect(calls).toEqual(['check', 'record'])
    deps.limit = async () => null
    await runChatSend(request({}), deps)
    expect(sent).toHaveLength(2)
  })

  it('relays to an unpaired server through the one connected computer, awaiting approval', async () => {
    const { deps, sent } = harness({ message: { id: 'msg_hub_1' }, client: "Alice's Mac" })
    deps.hubComputers = async () => [{ name: "Alice's Mac", onClient: 'install-mac' }]
    const receipt = await runChatSend(
      request({ to: 'orca_session_id:far-0001@build-b', type: 'question' }),
      deps
    )
    expect(sent).toEqual([
      {
        to: 'hub-relay:build-b/orca_session_id:far-0001',
        onClient: 'install-mac',
        subject: 'Build is green',
        body: 'Build is green',
        type: 'question'
      }
    ])
    expect(receipt).toMatchObject({
      status: 'awaiting-approval',
      messageId: 'msg_hub_1',
      route: { kind: 'hub', via: "Alice's Mac", server: 'build-b' }
    })
    expect(formatChatSendReceipt(receipt)).toContain(
      "Route: hub relay through Alice's Mac to build-b"
    )
  })

  it('with --queue and --via, queues for a computer that is not connected now, with a 24 h deadline', async () => {
    const { deps, sent } = harness({ message: { id: 'msg_hub_2' } })
    deps.hubComputers = async () => []
    deps.now = () => 1_000
    const receipt = await runChatSend(
      request({ to: 'term_abc@build-b', queue: true, via: 'install-mac' }),
      deps
    )
    expect(sent[0]?.to).toBe(`hub-relay:build-b/term_abc;until=${1_000 + 24 * 60 * 60_000}`)
    expect(sent[0]?.onClient).toBe('install-mac')
    expect(receipt.status).toBe('queued')
  })

  it('refuses a hub relay it cannot route, before a word is sent', async () => {
    const { deps, sent } = harness()
    deps.hubComputers = async () => []
    await expect(runChatSend(request({ to: 'term_abc@build-b' }), deps)).rejects.toMatchObject({
      code: 'host_unknown'
    })
    deps.hubComputers = async () => [
      { name: 'mac-1', onClient: 'i-1' },
      { name: 'mac-2', onClient: 'i-2' }
    ]
    await expect(runChatSend(request({ to: 'term_abc@build-b' }), deps)).rejects.toMatchObject({
      code: 'hub_ambiguous'
    })
    await expect(
      runChatSend(request({ to: 'term_abc@build-b', via: 'mac-3' }), deps)
    ).rejects.toMatchObject({ code: 'remote_runtime_unavailable' })
    // A name can't be resolved on a server this host has no directory of.
    await expect(runChatSend(request({ to: 'maestro@build-b' }), deps)).rejects.toMatchObject({
      code: 'hub_needs_address'
    })
    // An older host without the relay keeps its old refusal.
    deps.hubComputers = async () => null
    await expect(runChatSend(request({ to: 'term_abc@build-b' }), deps)).rejects.toMatchObject({
      code: 'host_unknown'
    })
    expect(sent).toHaveLength(0)
  })

  it('dry-runs a hub relay as the --on-client send it would be', async () => {
    const { deps, sent } = harness()
    deps.hubComputers = async () => [{ name: 'mac', onClient: 'install-mac' }]
    const receipt = await runChatSend(request({ to: 'term_abc@build-b', dryRun: true }), deps)
    expect(sent).toHaveLength(0)
    expect(receipt.command).toContain('--on-client install-mac')
    expect(receipt.command).toContain('--to hub-relay:build-b/term_abc')
  })
})

// Overhedge: server → Mac chat delivery. From a server, a desktop that pulls from it is a host too.
const MAC_CHATS: ChatDirectory = {
  hosts: [
    { hostId: 'local', label: 'orca-ide', chats: [] },
    {
      hostId: 'client:install-a',
      label: "Alice's Mac",
      client: { onClient: 'install-a', connected: false, capable: true, allowed: true },
      chats: [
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
    },
    {
      hostId: 'client:install-b',
      label: 'Old Mac',
      client: { onClient: 'install-b', connected: true, capable: false, allowed: false },
      chats: []
    }
  ]
}

function macHarness(answer: unknown) {
  const sent: ChatSendMail[] = []
  const deps: ChatSendDeps = {
    directory: async () => MAC_CHATS,
    send: async (mail) => {
      sent.push(mail)
      return answer
    }
  }
  return { deps, sent }
}

describe('runChatSend to a chat on a desktop that pulls from this server', () => {
  it('routes with --on-client and reports queued with the reason while the desktop is away', async () => {
    const h = macHarness({
      message: { id: 'msg_9', to: 'orca_session_id:macchat-0001' },
      client: "Alice's Mac",
      queued: { reason: "Alice's Mac isn't connected; delivered when it connects." }
    })
    const receipt = await runChatSend(request({ to: 'release notes' }), h.deps)
    expect(h.sent).toEqual([
      {
        to: 'orca_session_id:macchat-0001',
        onClient: 'install-a',
        subject: 'Build is green',
        body: 'Build is green',
        type: 'status'
      }
    ])
    expect(receipt).toMatchObject({
      status: 'queued',
      messageId: 'msg_9',
      queuedReason: "Alice's Mac isn't connected; delivered when it connects.",
      route: { kind: 'client', onClient: 'install-a', connected: false, host: "Alice's Mac" }
    })
    const text = formatChatSendReceipt(receipt)
    expect(text).toContain('--on-client install-a; delivered when it is connected')
    expect(text).toContain("Queued: Alice's Mac isn't connected")
  })

  it('names the --on-client command on a dry run, addressed by the computer name', async () => {
    const h = macHarness({})
    const receipt = await runChatSend(
      request({ to: "release notes@alice's mac", dryRun: true }),
      h.deps
    )
    expect(h.sent).toEqual([])
    expect(receipt.command).toContain('--on-client install-a')
    expect(receipt.to.address).toBe('orca_session_id:macchat-0001@install-a')
  })

  it('says why an older desktop has no chats to send to', async () => {
    await expect(
      runChatSend(request({ to: 'orca_session_id:macchat-0002@install-b' }), macHarness({}).deps)
    ).rejects.toMatchObject({
      code: 'not_found',
      message: expect.stringContaining(
        "Old Mac runs an older Orca that can't take mail for its chats"
      )
    })
  })

  it('lists the desktop as a paired computer with its state and note', () => {
    const text = formatChatList(chatListView(MAC_CHATS))
    expect(text).toContain(
      "Alice's Mac (paired computer, not connected: delivered when it connects, within 24 h, --on-client install-a)"
    )
    expect(text).toContain('    orca_session_id:macchat-0001@install-a')
    expect(text).toContain(
      'Old Mac (paired computer, connected, --on-client install-b)\n  Old Mac runs an older Orca'
    )
  })
})
