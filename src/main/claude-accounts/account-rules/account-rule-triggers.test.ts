// Overhedge: a time or cron rule on an ordinary (unpinned) Claude terminal must fire: the pane
// runs on the host's selection. A closed pane has no account, so its rules wait.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import type { AccountRulesHost } from './account-rules-runtime'
import { AccountRuleTriggers } from './account-rule-triggers'

const dir = mkdtempSync(join(tmpdir(), 'account-rule-triggers-'))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('an unpinned running terminal is on the host selection; a closed one has none', () => {
  const router = {
    pointerPath: join(dir, 'selected-host'),
    savedAccounts: () => [],
    selectedProfile: () => ({ accountId: 'selected' })
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: currentAccount reads only the router and terminalRunning.
  const host = {
    router: () => router,
    terminalRunning: (paneKey: string) => paneKey === 'tab1:leaf1'
  } as unknown as AccountRulesHost
  const triggers = new AccountRuleTriggers(host, {
    rules: async () => [],
    limitRule: async () => null,
    switchFor: async () => {},
    markFired: async () => {}
  })
  expect(triggers.currentAccount('terminal:tab1:leaf1')).toBe('selected')
  expect(triggers.currentAccount('terminal:tab9:gone')).toBeUndefined()
})
