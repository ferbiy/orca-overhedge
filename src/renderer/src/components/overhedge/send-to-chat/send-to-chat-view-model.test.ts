import { describe, expect, it } from 'vitest'
import type { OpenChatSourceListing } from '../../native-chat/open-chat-mentions/open-chat-mention-rows'
import {
  SEND_TO_CHAT_KIND_OPTIONS,
  filterSendToChatGroups,
  findSendToChatRow,
  sendToChatComposeState,
  sendToChatKindLabel,
  sendToChatGroups,
  sendToChatSenderLabel,
  sendToChatSenderProblem,
  type SendToChatSender
} from './send-to-chat-view-model'
import { sendToChatMailType } from '../../../../../shared/chat-mentions/send-to-chat-contract'
import type { OpenChatRow } from '../../../../../shared/chat-mentions/open-chat-contracts'

const SELF = '11111111-2222-4333-8444-555555555555'
const sender: SendToChatSender = { sessionId: SELF, environmentId: null }

function chat(address: string, extra: Partial<OpenChatRow> = {}): OpenChatRow {
  return {
    address,
    kind: 'chat',
    agent: 'claude',
    state: 'done',
    workspace: 'overhedge-api',
    title: 'Fix the API',
    updatedAt: 1,
    ...extra
  }
}

const listings: OpenChatSourceListing[] = [
  {
    hostId: 'runtime:env-1',
    hostLabel: 'orca-ide',
    sameHost: false,
    selector: 'orca-ide',
    chats: [
      chat('orca_session_id:server-chat-0001', {
        userName: 'MAESTRO',
        workspace: 'maestro',
        state: 'working'
      }),
      chat('orca_session_id:server-chat-0002', { title: 'arbitrager work', agent: 'codex' })
    ]
  },
  {
    hostId: 'local',
    hostLabel: 'this Mac',
    sameHost: true,
    chats: [
      chat(`orca_session_id:${SELF}`, { userName: 'maestro-api', chatSessionId: SELF }),
      chat('orca_session_id:local-chat-0001', { userName: 'reviewer' }),
      chat('term_abc123', { kind: 'terminal', title: null }),
      chat('not-an-address')
    ]
  },
  {
    hostId: 'runtime:env-2',
    hostLabel: 'orca-ide-2',
    sameHost: false,
    chats: [chat('orca_session_id:no-route-0001')]
  }
]

describe('sendToChatGroups', () => {
  const groups = sendToChatGroups(listings, sender)

  it('groups by host with this computer first and leaves the sending chat out', () => {
    expect(groups.map((group) => group.hostLabel)).toEqual(['this Mac', 'orca-ide', 'orca-ide-2'])
    const addresses = groups.flatMap((group) => group.rows.map((row) => row.address))
    expect(addresses).not.toContain(`orca_session_id:${SELF}`)
  })

  it("uses the user's name, else the Orca title, else the workspace, never an invented one", () => {
    const local = groups[0]!.rows
    expect(local[0]).toMatchObject({ name: 'reviewer', named: true })
    expect(local.find((row) => row.address === 'term_abc123')).toMatchObject({
      name: 'overhedge-api',
      named: false
    })
    expect(groups[1]!.rows.find((row) => row.agent === 'codex')).toMatchObject({
      name: 'arbitrager work',
      named: false,
      secondary: 'overhedge-api · orca-ide · Codex chat'
    })
  })

  it('carries --on for a paired server and says why a row cannot be picked', () => {
    expect(findSendToChatRow(groups, 'orca_session_id:server-chat-0001')).toMatchObject({
      on: 'orca-ide',
      state: 'working'
    })
    expect(findSendToChatRow(groups, 'orca_session_id:local-chat-0001')).not.toHaveProperty('on')
    expect(findSendToChatRow(groups, 'not-an-address')?.disabledReason).toMatch(/no address/)
    expect(findSendToChatRow(groups, 'orca_session_id:no-route-0001')?.disabledReason).toMatch(
      /orca-ide-2/
    )
  })

  it('names the sender as the user named it', () => {
    expect(sendToChatSenderLabel(listings, sender)).toBe('maestro-api')
  })
})

describe('filterSendToChatGroups', () => {
  const groups = sendToChatGroups(listings, sender)

  it('matches names fuzzily, then workspace, host or agent', () => {
    const names = (query: string) =>
      filterSendToChatGroups(groups, query).flatMap((group) => group.rows.map((row) => row.name))
    expect(names('mstr')).toEqual(['MAESTRO'])
    expect(names('rev')).toEqual(['reviewer'])
    expect(names('codex')).toEqual(['arbitrager work'])
    expect(names('zzz')).toEqual([])
    expect(filterSendToChatGroups(groups, '  ')).toHaveLength(groups.length)
  })
})

describe('sendToChatSenderProblem', () => {
  it('needs a chat on this computer', () => {
    expect(sendToChatSenderProblem(null)).toBe('no-chat')
    expect(sendToChatSenderProblem({ sessionId: SELF, environmentId: 'env-1' })).toBe('remote-chat')
    expect(sendToChatSenderProblem({ sessionId: SELF, environmentId: undefined })).toBe(
      'unknown-host'
    )
    expect(sendToChatSenderProblem(sender)).toBeNull()
  })
})

describe('kinds', () => {
  it('maps Message / Question / Handoff to status / question / handoff mail', () => {
    expect(SEND_TO_CHAT_KIND_OPTIONS.map(sendToChatKindLabel)).toEqual([
      'Message',
      'Question',
      'Handoff'
    ])
    expect(SEND_TO_CHAT_KIND_OPTIONS.map(sendToChatMailType)).toEqual([
      'status',
      'question',
      'handoff'
    ])
  })
})

describe('sendToChatComposeState', () => {
  const groups = sendToChatGroups(listings, sender)
  const recipient = findSendToChatRow(groups, 'orca_session_id:local-chat-0001')

  it('counts characters and allows a plain message', () => {
    expect(
      sendToChatComposeState({ message: 'hello', recipient, senderProblem: null, sending: false })
    ).toEqual({ counter: '5 / 4000', overLimit: false, canSend: true })
  })

  it('guards length, a leading slash, an empty message, a missing or disabled recipient', () => {
    const state = (
      message: string,
      extra: Partial<Parameters<typeof sendToChatComposeState>[0]> = {}
    ) =>
      sendToChatComposeState({ message, recipient, senderProblem: null, sending: false, ...extra })
    expect(state('x'.repeat(4001))).toMatchObject({ overLimit: true, canSend: false })
    expect(state('/clear').reason).toMatch(/command/)
    expect(state('   ').canSend).toBe(false)
    expect(state('hi', { recipient: undefined }).reason).toBe('Pick a chat to send to.')
    expect(
      state('hi', { recipient: findSendToChatRow(groups, 'orca_session_id:no-route-0001') }).canSend
    ).toBe(false)
    expect(state('hi', { senderProblem: 'remote-chat' }).reason).toMatch(/paired server/)
    expect(state('hi', { sending: true }).canSend).toBe(false)
  })
})
