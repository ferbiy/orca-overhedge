import { describe, expect, it } from 'vitest'
import type { OpenChatSourceListing } from '../../native-chat/open-chat-mentions/open-chat-mention-rows'
import type { OpenChatRow } from '../../../../../shared/chat-mentions/open-chat-contracts'
import {
  SEND_TO_CHAT_UNKNOWN_ACCOUNT,
  sendToChatAccountChatIds,
  sendToChatAccountLabel,
  sendToChatListingTarget,
  type SendToChatHostAccounts
} from './send-to-chat-accounts'
import {
  filterSendToChatGroups,
  findSendToChatRow,
  sendToChatGroups
} from './send-to-chat-view-model'

const WORK = { id: 'aaaa1111-work', label: 'work@example.com', shortId: 'aaaa1111' }
const TEAM = {
  id: 'bbbb2222-team',
  label: 'team@example.com',
  shortId: 'bbbb2222',
  displayName: 'Team'
}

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

const host: SendToChatHostAccounts = {
  accounts: [WORK, TEAM],
  chats: [
    { chatId: 'sess-work', accountId: WORK.id, source: 'pin' },
    { chatId: 'sess-team', accountId: TEAM.id, source: 'global' },
    { chatId: 'sess-system', accountId: null, source: 'global' }
  ]
}

describe('sendToChatAccountLabel', () => {
  it("shows what the Account pill shows: the user's name, else the email's local part", () => {
    expect(sendToChatAccountLabel(host, { agent: 'claude', chatSessionId: 'sess-work' })).toBe(
      'work'
    )
    expect(sendToChatAccountLabel(host, { agent: 'claude', chatSessionId: 'sess-team' })).toBe(
      'Team'
    )
    expect(sendToChatAccountLabel(host, { agent: 'claude', chatSessionId: 'sess-system' })).toBe(
      'System default'
    )
  })

  it('says — for a Claude chat its host could not tell (a terminal, an unreported chat)', () => {
    expect(sendToChatAccountLabel(host, { agent: 'claude' })).toBe(SEND_TO_CHAT_UNKNOWN_ACCOUNT)
    expect(sendToChatAccountLabel(host, { agent: 'claude', chatSessionId: 'gone' })).toBe('—')
  })

  it('shows nothing for other agents, unread or old hosts, and hosts without managed accounts', () => {
    expect(
      sendToChatAccountLabel(host, { agent: 'codex', chatSessionId: 'sess-work' })
    ).toBeUndefined()
    expect(
      sendToChatAccountLabel(undefined, { agent: 'claude', chatSessionId: 'sess-work' })
    ).toBeUndefined()
    expect(
      sendToChatAccountLabel(
        { accounts: [], chats: host.chats },
        { agent: 'claude', chatSessionId: 'sess-work' }
      )
    ).toBeUndefined()
  })
})

describe('sendToChatListingTarget / sendToChatAccountChatIds', () => {
  const base = { sameHost: false, hostLabel: 'orca-ide', chats: [] }

  it('asks this computer, or a paired server by its environment', () => {
    expect(sendToChatListingTarget({ ...base, hostId: 'local', sameHost: true })).toEqual({
      kind: 'local'
    })
    expect(sendToChatListingTarget({ ...base, hostId: 'runtime:env-1' })).toEqual({
      kind: 'environment',
      environmentId: 'env-1'
    })
    expect(
      sendToChatListingTarget({ ...base, hostId: 'runtime:x', environmentId: 'env-2' })
    ).toEqual({ kind: 'environment', environmentId: 'env-2' })
  })

  it('never asks an unreachable or legacy host', () => {
    expect(sendToChatListingTarget({ ...base, hostId: 'runtime:a', unreachable: true })).toBeNull()
    expect(sendToChatListingTarget({ ...base, hostId: 'runtime:a', legacy: true })).toBeNull()
  })

  it("asks only about Claude chats' structured sessions, once each", () => {
    expect(
      sendToChatAccountChatIds({
        ...base,
        hostId: 'local',
        chats: [
          chat('orca_session_id:a', { chatSessionId: 'sess-work' }),
          chat('orca_session_id:b', { chatSessionId: 'sess-work' }),
          chat('orca_session_id:c', { agent: 'codex', chatSessionId: 'sess-codex' }),
          chat('term_x', { kind: 'terminal' })
        ]
      })
    ).toEqual(['sess-work'])
  })
})

describe('sendToChatGroups with accounts', () => {
  const listings: OpenChatSourceListing[] = [
    {
      hostId: 'local',
      hostLabel: 'this Mac',
      sameHost: true,
      chats: [
        chat('orca_session_id:a', { userName: 'reviewer', chatSessionId: 'sess-work' }),
        chat('orca_session_id:b', { userName: 'bot', agent: 'codex', chatSessionId: 'sess-c' }),
        chat('term_x', { kind: 'terminal', userName: 'paper' })
      ]
    },
    {
      hostId: 'runtime:env-old',
      hostLabel: 'old-server',
      sameHost: false,
      selector: 'old-server',
      chats: [chat('orca_session_id:z', { userName: 'legacy', chatSessionId: 'sess-z' })]
    }
  ]
  const groups = sendToChatGroups(listings, null, new Map([['local', host]]))

  it('adds the account as the last segment of a Claude row', () => {
    expect(findSendToChatRow(groups, 'orca_session_id:a')).toMatchObject({
      secondary: 'overhedge-api · this Mac · Claude chat · work',
      account: 'work'
    })
    expect(findSendToChatRow(groups, 'term_x')?.secondary).toBe(
      'overhedge-api · this Mac · Claude terminal · —'
    )
  })

  it('leaves it out for other agents and for a host that did not answer the read', () => {
    const codex = findSendToChatRow(groups, 'orca_session_id:b')
    expect(codex?.secondary).toBe('overhedge-api · this Mac · Codex chat')
    expect(codex).not.toHaveProperty('account')
    expect(findSendToChatRow(groups, 'orca_session_id:z')?.secondary).toBe(
      'overhedge-api · old-server · Claude chat'
    )
  })

  it('lets the search find chats by account', () => {
    const names = filterSendToChatGroups(groups, 'work').flatMap((group) =>
      group.rows.map((row) => row.name)
    )
    expect(names).toEqual(['reviewer'])
  })
})
