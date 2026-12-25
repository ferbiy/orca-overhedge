// Overhedge: a chat may only move to an account whose own hooks include every hook of the account
// it leaves (and whose scripts exist), and only to an allowed account when the list is set.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { checkAccountSwitch } from './account-switch-gate'

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'account-switch-gate-'))
  mkdirSync(join(dir, 'kit'))
  writeFileSync(join(dir, 'kit', 'guard.py'), '')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const home = (id: string) => join(dir, 'profiles', id)
const router = {
  pointerPath: '/unused/selected-host',
  coveredBySystemDefault: () => false,
  accountHome: (id: string) => home(id),
  systemDefaultHome: () => join(dir, 'default'),
  savedAccounts: () => [],
  selectedProfile: () => null
}
const hooks = (accountId: string, table: Record<string, unknown[]>) => {
  mkdirSync(home(accountId), { recursive: true })
  writeFileSync(join(home(accountId), 'settings.json'), JSON.stringify({ hooks: table }))
}
const entry = (command: string, matcher = 'Bash') => ({
  matcher,
  hooks: [{ type: 'command', command }]
})
const check = (from: string | null, to: string, allowedAccounts: string[] = []) =>
  checkAccountSwitch({
    router,
    from,
    to,
    allowedAccounts,
    labelOf: (id) => id ?? 'System default',
    userHome: dir
  })

it('refuses a target that lacks a hook of the current account, naming it', async () => {
  const guard = entry(`python3 ${join(dir, 'kit', 'guard.py')}`)
  const extra = entry('python3 /elsewhere/extra.py', 'Write')
  hooks('a', { PreToolUse: [guard] })
  hooks('b', { PreToolUse: [] })
  hooks('c', { PreToolUse: [guard, extra], Stop: [entry('echo done', '')] })

  const refused = await check('a', 'b')
  expect(refused.ok).toBe(false)
  expect(!refused.ok && refused.reason).toContain(
    `PreToolUse: python3 ${join(dir, 'kit', 'guard.py')}`
  )
  // A superset passes; extra hooks on the target are fine.
  expect(await check('a', 'c')).toEqual({ ok: true })
  // Leaving an account with no own hooks always passes.
  expect(await check('b', 'a')).toEqual({ ok: true })
})

it('refuses a hook whose script is gone, unless the hook guards it with test -f', async () => {
  const gone = join(dir, 'kit', 'gone.py')
  hooks('a', {
    Stop: [entry(`python3 ${gone}`, ''), entry(`test -f ${gone} && python3 ${gone}`, '')]
  })
  hooks('b', {
    Stop: [entry(`python3 ${gone}`, ''), entry(`test -f ${gone} && python3 ${gone}`, '')]
  })
  const refused = await check('a', 'b')
  expect(!refused.ok && refused.reason).toContain(`script ${gone} is missing`)
  expect(!refused.ok && refused.reason.match(/missing/g)?.length).toBe(1)
})

it('refuses an account outside the allowed list, before any hook check', async () => {
  hooks('a', {})
  hooks('b', {})
  expect((await check('a', 'b', ['a', 'c'])).ok).toBe(false)
  expect(await check('a', 'c', ['a', 'c'])).toEqual({ ok: true })
})
