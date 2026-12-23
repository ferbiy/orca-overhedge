// Overhedge: a profile's own hook entries survive the default-home settings sync Orca runs on every
// start (the build 60 restart dropped a kit's eight guard hooks this way).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { wrapRuntimeHomeHookCommand } from '../../../agent-hooks/installation/commands/runtime-home-hook-command'
import { syncClaudeProfileSettings } from './claude-profile-settings'
import { profileHooksRecordPath } from './overhedge-profile-hooks'

let dir = ''
let source = ''
let target = ''
let record = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'overhedge-profile-hooks-'))
  source = join(dir, 'default-settings.json')
  target = join(dir, 'account-settings.json')
  record = join(dir, 'settings-sync.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const write = (file: string, value: unknown): void => writeFileSync(file, JSON.stringify(value))
const read = (file: string): { hooks?: Record<string, unknown[]> } & Record<string, unknown> =>
  JSON.parse(readFileSync(file, 'utf8'))
const group = (command: string, matcher?: string): Record<string, unknown> => ({
  ...(matcher ? { matcher } : {}),
  hooks: [{ type: 'command', command }]
})

const oldManaged = group(
  wrapRuntimeHomeHookCommand('claude-hook', {
    neutralJsonWhenMissing: true,
    posixExecDrain: false
  }),
  '*'
)
const newManaged = group('managed-new-form', '*')
const guardBash = group('python3 /kit/guard.py', 'Bash')
const guardFiles = group(
  'python3 /kit/guard.py',
  'Read|Grep|Glob|Edit|MultiEdit|Write|NotebookEdit'
)
const stopGate = group('python3 /kit/flow-gate.py')
const userStop = group('python3 /home/founder-cmd-length.py')

it('keeps a tool’s hooks in the profile when the default home’s hooks change on a restart', async () => {
  write(source, { model: 'opus', hooks: { PreToolUse: [oldManaged], Stop: [userStop] } })
  expect(await syncClaudeProfileSettings(source, target, record)).toBe('synced')

  // A kit registers its guards in the profile's settings.json, beside keys it does not own.
  const synced = read(target)
  write(target, {
    ...synced,
    enabledMcpjsonServers: ['kit'],
    hooks: {
      PreToolUse: [oldManaged, guardBash, guardFiles],
      Stop: [userStop, stopGate]
    }
  })

  // The next Orca build rewrites its own managed hook in the default home, then restarts.
  write(source, { model: 'opus', hooks: { PreToolUse: [newManaged], Stop: [userStop] } })
  expect(await syncClaudeProfileSettings(source, target, record)).toBe('synced')

  expect(read(target)).toEqual({
    model: 'opus',
    enabledMcpjsonServers: ['kit'],
    hooks: {
      PreToolUse: [newManaged, guardBash, guardFiles],
      Stop: [userStop, stopGate]
    }
  })
  // And a second restart changes nothing.
  expect(await syncClaudeProfileSettings(source, target, record)).toBe('unchanged')
})

it('still drops a hook the person removed from the default home', async () => {
  write(source, { hooks: { Stop: [userStop, stopGate] } })
  await syncClaudeProfileSettings(source, target, record)
  write(source, { hooks: { Stop: [userStop] } })
  await syncClaudeProfileSettings(source, target, record)
  expect(read(target).hooks).toEqual({ Stop: [userStop] })
})

it('keeps the profile’s own hooks with no record of the last sync, and drops stale Orca forms', async () => {
  // The first start after the upgrade (no hook record), and a profile never synced with records.
  write(target, { hooks: { PreToolUse: [oldManaged, guardBash] } })
  write(source, { theme: 'dark', hooks: { PreToolUse: [newManaged] } })
  expect(await syncClaudeProfileSettings(source, target, record)).toBe('synced')
  expect(read(target)).toEqual({
    theme: 'dark',
    hooks: { PreToolUse: [newManaged, guardBash] }
  })
  expect(read(profileHooksRecordPath(record))).toHaveProperty('PreToolUse')
})

it('keeps the profile’s hooks when the default home has none any more', async () => {
  write(source, { hooks: { Stop: [userStop] } })
  await syncClaudeProfileSettings(source, target, record)
  write(target, { hooks: { Stop: [userStop, stopGate] } })
  write(source, {})
  await syncClaudeProfileSettings(source, target, record)
  expect(read(target)).toEqual({ hooks: { Stop: [stopGate] } })
})
