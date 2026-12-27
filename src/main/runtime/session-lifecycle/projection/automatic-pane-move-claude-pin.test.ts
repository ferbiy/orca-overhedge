// @orca-isolated-worker: mocks the installed Claude router that the mover reads.
// Overhedge: an automatic switch restart of a pinned Claude terminal records the pin it relaunches
// under, so later limits are not charged to the switch target.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { ClaudeManagedAccount } from '../../../../shared/agent-accounts/managed-account-types'
import type {
  AutomaticSwitchTerminalAdapter,
  AutomaticSwitchTerminalPane
} from '../../../providers/accounts/automatic-switch-adapter'
import { claudeChatAccountPinsFor } from '../../../claude-accounts/chat-pins/claude-chat-account-pin-store'

const state = vi.hoisted(
  (): {
    router:
      | { pointerPath: string; savedAccounts: () => readonly ClaudeManagedAccount[] }
      | undefined
  } => ({ router: undefined })
)

vi.mock('../../../claude-accounts/profiles/routing/claude-profile-installed-router', () => ({
  getClaudeProfileRouter: () => state.router
}))

const { AutomaticPaneMover } = await import('./automatic-pane-move')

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

function pane(ptyId: string, paneKey: string): AutomaticSwitchTerminalPane {
  return {
    agent: 'claude',
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mover reads only ptyId from the record here.
    pty: { ptyId } as never,
    paneKey,
    session: { key: 'session_id', id: `s-${ptyId}` }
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

it('records the pin, not the switch target, for a pinned terminal it restarts', async () => {
  dir = mkdtempSync(join(tmpdir(), 'pane-move-pin-'))
  const router = {
    pointerPath: join(dir, 'claude-profiles', 'selected-host'),
    savedAccounts: () => [account('acct-a'), account('acct-b')]
  }
  state.router = router
  claudeChatAccountPinsFor(router).set('terminal:tab-p:leaf-p', 'acct-a')
  const noted = new Map<string, string | null | undefined>()
  const adapter: AutomaticSwitchTerminalAdapter = {
    agents: ['claude'],
    resumes: true,
    hostAccount: () => 'acct-b',
    panes: async () => [],
    paneAccount: () => 'acct-a',
    noteRestarted: (ptyId, accountId) => {
      noted.set(ptyId, accountId)
    }
  }
  const mover = new AutomaticPaneMover({
    isSwitchingEnabled: () => true,
    phaseOf: () => 'rest',
    restartRefusalBeforeStop: () => null,
    restartAgentPaneInPlace: async (ptyId) => ({ ok: true, ptyId: `${ptyId}-next` })
  })

  expect((await mover.movePane('claude', adapter, pane('pinned', 'tab-p:leaf-p'))).moved).toBe(true)
  expect((await mover.movePane('claude', adapter, pane('free', 'tab-f:leaf-f'))).moved).toBe(true)
  expect(noted.get('pinned-next')).toBe('acct-a')
  expect(noted.get('free-next')).toBe('acct-b')
})
