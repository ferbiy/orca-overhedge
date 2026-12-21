// Overhedge: "Move this chat to" on a usage-limited Claude chat pins the chat to another managed
// account and continues it. The continue only works if the host replaces the child that still runs
// on the spent account: upstream's outgrown-child retirement decides that from the launch account
// home, which our pin answers. Build 69 (1.4.295) kept such a chat on the spent account while it had
// open subagent work, so every continue failed at once; upstream 1.4.311 (#67510) retires a
// switched spent-account child past stalled subagents. These cases pin that path end to end, from
// the pin store to the retirement and the next launch.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import type { AgentJournalSubmission } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { USER_MESSAGE_SOURCE } from '../../../shared/agent-session/journal/agent-session-message-source'
import { retireOutgrownStructuredAgentSessionChild } from '../../native-chat/agent-session-wire/recovery/structured-agent-session-outgrown-child'
import { prepareClaudeLaunchAccount } from '../../claude/structured/launch/claude-launch-account'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'
import { claudeAccountPreparation } from './claude-chat-account-preparation'
import { pinnedClaudeLaunchAccountHome } from './claude-chat-account-pin-home'

// The host-wide selection stays on the spent account A, as when a person uses "Move this chat to".
vi.mock('../../runtime/agent-session/environment/structured-agent-account-home', () => ({
  resolveStructuredClaudeAccountHomePath: async () => '/profiles/a'
}))

type Session = NonNullable<Parameters<typeof retireOutgrownStructuredAgentSessionChild>[1]>

function account(id: string): ClaudeManagedAccount {
  return {
    id,
    email: `${id}@example.com`,
    managedAuthPath: `/profiles/${id}`,
    authMethod: 'subscription-oauth',
    createdAt: 0,
    updatedAt: 0,
    lastAuthenticatedAt: 0
  }
}

const A = account('a')
const B = account('b')

let dir: string | undefined
afterEach(() => {
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

function routerFixture() {
  dir = mkdtempSync(join(tmpdir(), 'limit-move-'))
  const reads = {
    pointerPath: join(dir, 'claude-profiles', 'selected-host'),
    coveredBySystemDefault: () => false,
    accountHome: (id: string) => `/profiles/${id}`,
    systemDefaultHome: () => '/home/u/.claude'
  }
  return {
    ...reads,
    savedAccounts: () => [A, B],
    prepareLaunch: async () => claudeAccountPreparation(reads, A.id),
    prepareLaunchForAccount: async () => {}
  }
}

/** A chat whose Claude child launched on A and stopped on A's usage limit. */
function limitedChatOnA(): Session {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: retirement reads only the child's identity, phase, fence, close and account home, the revision and these journal members.
  return {
    child: {
      phase: 'ready',
      fence: 1,
      accountHome: { variable: 'CLAUDE_CONFIG_DIR', path: '/profiles/a' }
    },
    operationalRevision: 0,
    journal: {
      cursor: () => ({ epoch: 'e', sequence: 1 }),
      physicalCursor: () => ({ epoch: 'e', sequence: 1 }),
      reads: {
        outgrownChild: async () => ({
          signedOut: false,
          usageLimited: true,
          nextMessage: null,
          newestTurnCompletedAt: undefined
        })
      }
    }
  } as unknown as Session
}

const PERSON_CONTINUE: AgentJournalSubmission = {
  clientMessageId: 'continue-1',
  fence: 1,
  payloadFingerprint: 'fp-continue-1',
  dispatchState: 'pending',
  providerItemId: null,
  reason: null,
  submittedAt: 1000,
  resolvedAt: null,
  source: USER_MESSAGE_SOURCE,
  options: {}
}

async function continueChat(
  router: ReturnType<typeof routerFixture>,
  work: { subagentsOpen?: boolean; backgroundCommandOpen?: boolean; next?: AgentJournalSubmission }
): Promise<boolean> {
  let stopped = false
  await retireOutgrownStructuredAgentSessionChild('chat-1', limitedChatOnA(), {
    work: {
      currentWork: async () => ({
        kind: 'child-work' as const,
        working: false,
        activeTurn: false,
        actionablePrompt: false,
        newestTurnCompletedAt: undefined
      }),
      childWork: () => [],
      childWorkOpen: () => work.subagentsOpen === true || work.backgroundCommandOpen === true,
      nonAgentChildWorkOpen: () => work.backgroundCommandOpen === true,
      providerHoldsDispatch: () => false
    },
    // What the host reads for a Claude chat: the pin first (structured-session-account-home.ts),
    // else the host-wide selection, which is still A here.
    launchAccountHome: async () =>
      pinnedClaudeLaunchAccountHome('chat-1', router) ?? {
        variable: 'CLAUDE_CONFIG_DIR',
        path: '/profiles/a'
      },
    ...(work.next ? { next: work.next } : {}),
    stopAgent: async (_id, onlyIf) => {
      stopped = !onlyIf || onlyIf()
    },
    logger: { warn: vi.fn(), error: vi.fn() }
  })
  return stopped
}

describe('Move this chat to, on a usage-limited Claude chat with open subagents', () => {
  it('keeps the spent child while the chat is not moved (open subagents hold it)', async () => {
    const router = routerFixture()
    expect(await continueChat(router, { subagentsOpen: true })).toBe(false)
  })

  it('replaces the spent child once the chat is pinned to another account', async () => {
    const router = routerFixture()
    claudeChatAccountPinsFor(router).set('chat-1', B.id)
    expect(await continueChat(router, { subagentsOpen: true })).toBe(true)
  })

  it('replaces it over a stalled background command when a person continues', async () => {
    const router = routerFixture()
    claudeChatAccountPinsFor(router).set('chat-1', B.id)
    expect(await continueChat(router, { backgroundCommandOpen: true })).toBe(false)
    expect(await continueChat(router, { backgroundCommandOpen: true, next: PERSON_CONTINUE })).toBe(
      true
    )
  })

  it('starts the replacement on the pinned account, not the host-wide selection', async () => {
    const router = routerFixture()
    claudeChatAccountPinsFor(router).set('chat-1', B.id)
    const recipe = await prepareClaudeLaunchAccount(router, {}, '/record/home', false, 'chat-1')
    expect(recipe).toMatchObject({ route: 'managed', accountId: B.id, home: '/profiles/b' })
  })
})
