// @orca-isolated-worker: mocks the installed Claude router that the pin lookup reads.
// Overhedge: after a host-wide account switch, upstream continues usage-limited chats that moved
// with it (1.4.320, #74405). A pinned chat did not move, and must not decide that for the others.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'

const state = vi.hoisted((): { router: unknown } => ({ router: undefined }))
vi.mock('../profiles/routing/claude-profile-installed-router', () => ({
  getClaudeProfileRouter: () => state.router
}))

const { UsageLimitAccountHolds } =
  await import('../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-account-hold')
const { pinnedClaudeLaunchAccountHome } = await import('./claude-chat-account-pin-home')

const NOW = 1_000_000
const home = (id: string) => ({ variable: 'CLAUDE_CONFIG_DIR' as const, path: `/profiles/${id}` })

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

let dir: string | undefined
afterEach(() => {
  state.router = undefined
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

it.each([
  ['pinned first', ['pinned', 'free']],
  ['unpinned first', ['free', 'pinned']]
])('moves only the unpinned limited chat to the new host account (%s)', async (_name, order) => {
  dir = mkdtempSync(join(tmpdir(), 'pin-attribution-'))
  const router = {
    pointerPath: join(dir, 'claude-profiles', 'selected-host'),
    savedAccounts: () => [account('a'), account('b')],
    coveredBySystemDefault: () => false,
    accountHome: (id: string) => `/profiles/${id}`,
    systemDefaultHome: () => '/home/u/.claude'
  }
  state.router = router
  claudeChatAccountPinsFor(router).set('pinned', 'a')

  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: attribution reads only these fields
  const host = {
    store: {
      getRecord: (sessionId: string) => ({
        sessionId,
        provider: 'claude',
        accountHome: home('a'),
        location: { wslDistro: null },
        launchedAccount: { fence: 3, accountHome: home('a'), accountId: 'a', route: 'managed' },
        lease: { runtimeFence: 3 }
      })
    },
    // The host-wide selection is now B; both chats hit their limit on A.
    launchAccountHome: async (record: { sessionId: string }) =>
      pinnedClaudeLaunchAccountHome(record.sessionId) ?? home('b')
  } as unknown as Parameters<InstanceType<typeof UsageLimitAccountHolds>['attribute']>[1]
  const cut = { turnItemId: 'turn-1', turnEndedAt: NOW, fence: 3, resetsAt: NOW + 3_600_000 }

  const holds = new UsageLimitAccountHolds()
  holds.beginPass(NOW)
  for (const id of order) {
    await holds.attribute(id, host, cut, NOW)
  }
  expect(holds.isSwitchedMove('free', cut)).toBe(true)
  expect(holds.isSwitchedMove('pinned', cut)).toBe(false)
})
