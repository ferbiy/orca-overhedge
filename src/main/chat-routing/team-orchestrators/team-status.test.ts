// Overhedge: what the team status record carries. Only the whitelisted facts of each routed
// orchestrator: no transcript, tool output, files, secrets, keys or account details; teammates'
// messages are listed only to the orchestrator's owner. See OVERHEDGE.md, "Team orchestrators".
import { afterEach, describe, expect, it } from 'vitest'
import { newPrincipalKey, principalKeyHash } from '../../../shared/chat-routing/external-inbox-key'
import type { NativeChatMessage } from '../../../shared/native-chat/native-chat-types'
import { teamChatMessageFacts } from '../../../shared/overhedge-team/team-chat-facts'
import { openSessionDecisions } from '../../../shared/overhedge-decisions/decision-session'
import {
  BINDING,
  createInboxRig,
  T0,
  type Rig
} from '../external-inbox/external-inbox.test-fixture'
import { setTeamChat } from './team-chats-store'
import { buildTeamStatus, type TeamStatusPorts } from './team-status'
import { sendTeamMessage, TeamSendLimiter } from './team-messages'

let rig: Rig | undefined
afterEach(() => {
  rig?.dispose()
  rig = undefined
})

const SECRETS = [
  'sk-ant-api03-SECRETSECRETSECRET',
  'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123',
  'owner.person@example.com',
  '/home/ubuntu/projects/atlas/.env',
  'DATABASE_URL=postgres://admin:hunter2@db.internal/atlas',
  'TRANSCRIPT-ONLY-WORDS'
]

function message(id: string, role: NativeChatMessage['role'], text: string): NativeChatMessage {
  return { id, role, blocks: [{ type: 'text', text }], timestamp: T0, source: 'transcript' }
}

/** A chat whose transcript is full of things a teammate must never see. */
const CHAT: NativeChatMessage[] = [
  message('u1', 'user', `Use ${SECRETS[0]} and mail ${SECRETS[2]}. TRANSCRIPT-ONLY-WORDS`),
  message(
    'a1',
    'assistant',
    [
      `I read ${SECRETS[3]}: \`${SECRETS[4]}\`. TRANSCRIPT-ONLY-WORDS here.`,
      '',
      '```',
      SECRETS[1],
      '```',
      '',
      '> [!DECISION]',
      '> Drop the old invoices table now, or keep it 30 days?',
      '> - Drop now',
      '> - Keep 30 days',
      '',
      '> [!SCHEDULED]',
      '> Thu 18:00 UTC: restart of the atlas API',
      '',
      `Next: wait for CI, token ${SECRETS[1]}, ask ${SECRETS[2]}.`
    ].join('\n')
  )
]

const words = (m: NativeChatMessage): string =>
  m.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('\n')

function ports(): TeamStatusPorts {
  return {
    chatFacts: async () => ({
      lastActivityAt: T0 - 60_000,
      turnRunning: true,
      ...teamChatMessageFacts(CHAT, words, openSessionDecisions)
    }),
    runWork: () => null
  }
}

function team() {
  rig = createInboxRig()
  const service = rig.service
  const keys = { alice: newPrincipalKey(), bob: newPrincipalKey() }
  for (const [person, key] of Object.entries(keys)) {
    service.addPrincipal({
      principal: `team-${person}`,
      source: 'team',
      keyHash: principalKeyHash(key)
    })
  }
  const atlas = {
    ...BINDING,
    chatLabel: 'atlas-orch',
    orcaSessionId: 'orca-atlas',
    sessionId: 's-atlas',
    workspace: 'atlas-ws'
  }
  service.addRoute({ routeId: 'team-alice--atlas', principal: 'team-alice', binding: atlas })
  service.addRoute({ routeId: 'team-bob--atlas', principal: 'team-bob', binding: atlas })
  setTeamChat(
    service.db,
    { orca_session_id: 'orca-atlas', chat_label: 'atlas-orch', owner: 'bob', project: 'atlas' },
    T0
  )
  return { service, keys }
}

describe('team status record', () => {
  it('carries only the whitelisted facts: no transcript, secrets, files or account details', async () => {
    const t = team()
    const status = await buildTeamStatus({
      db: t.service.db,
      grant: { principal: 'team-alice', person: 'alice' },
      ports: ports(),
      now: T0
    })
    expect(Object.keys(status).sort()).toEqual(['forYou', 'generatedAt', 'orchestrators', 'you'])
    const row = status.orchestrators[0]!
    expect(Object.keys(row).sort()).toEqual([
      'chat',
      'lastActivityAt',
      'openDecisions',
      'owner',
      'project',
      'routeId',
      'scheduled',
      'state',
      'turnRunning',
      'work'
    ])
    expect(row).toMatchObject({
      chat: 'atlas-orch',
      project: 'atlas',
      owner: 'bob',
      state: 'active',
      turnRunning: true,
      openDecisions: ['Drop the old invoices table now, or keep it 30 days?'],
      scheduled: ['Thu 18:00 UTC: restart of the atlas API'],
      work: { source: 'summary' }
    })
    const json = JSON.stringify(status)
    for (const secret of [...SECRETS, ...Object.values(t.keys), 's-atlas', 'orca-atlas', 'e1']) {
      expect(json).not.toContain(secret)
    }
    // Decision options and the session's account never travel either.
    expect(json).not.toContain('Keep 30 days')
    expect(json).not.toMatch(/account|email|session/i)
  })

  it('lists teammates’ messages only to the orchestrator’s owner', async () => {
    const t = team()
    sendTeamMessage({
      db: t.service.db,
      enqueue: (request) => t.service.enqueue({ request, key: t.keys.alice }),
      grant: { principal: 'team-alice', person: 'alice' },
      limiter: new TeamSendLimiter(),
      routeId: 'team-alice--atlas',
      text: 'Bob is out; can the restart wait?',
      clientMessageId: 'msg-00001',
      now: T0
    })
    const forBob = await buildTeamStatus({
      db: t.service.db,
      grant: { principal: 'team-bob', person: 'bob' },
      ports: ports(),
      now: T0 + 1000
    })
    expect(forBob.forYou).toMatchObject([
      { from: 'alice', chat: 'atlas-orch', preview: 'Bob is out; can the restart wait?' }
    ])
    const forAlice = await buildTeamStatus({
      db: t.service.db,
      grant: { principal: 'team-alice', person: 'alice' },
      ports: ports(),
      now: T0 + 1000
    })
    expect(forAlice.forYou).toEqual([])
  })

  it('reads the current work from an open orchestration run first', async () => {
    const t = team()
    const status = await buildTeamStatus({
      db: t.service.db,
      grant: { principal: 'team-alice', person: 'alice' },
      ports: {
        ...ports(),
        runWork: () => ({ objective: 'Billing export rewrite', done: 3, total: 7, running: 2 })
      },
      now: T0
    })
    expect(status.orchestrators[0]!.work).toEqual({
      source: 'orchestration',
      text: 'Billing export rewrite (3/7 tasks done, 2 running)'
    })
  })
})
