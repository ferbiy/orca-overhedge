import { execFileSync } from 'node:child_process'
import { chmod, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { UpdateNoticeFiles } from './update-notice-files'
import { updateCommandProblem } from './update-notice-run-script'

const NOTICE = {
  schema: 1,
  id: 'acme-tools',
  name: 'Acme Tools',
  installed: '2026-12-20.1',
  available: '2026-12-24.2',
  updateAvailable: true,
  important: false,
  notes: 'Faster sync.',
  command: [process.execPath, 'update']
}

let folder: string
let logged: string[]
let files: UpdateNoticeFiles
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'orca-update-notices-'))
  logged = []
  files = new UpdateNoticeFiles(folder, (message) => logged.push(message))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

async function put(value: unknown, name = 'acme-tools.json', mode = 0o600): Promise<string> {
  const path = join(folder, name)
  await writeFile(path, typeof value === 'string' ? value : JSON.stringify(value))
  await chmod(path, mode)
  return path
}

it('reads a tool with a good file and skips its progress file', async () => {
  await put(NOTICE)
  await put({ step: 1, steps: 2 }, 'acme-tools.progress.json')
  const { schema: _schema, ...notice } = NOTICE
  expect(await files.notices()).toEqual([notice])
  expect(logged).toEqual([])
})

it.each([
  ['bad JSON', '{'],
  ['an unknown schema', { ...NOTICE, schema: 2 }],
  ['an id that is not the file name', { ...NOTICE, id: 'other' }],
  ['a shell string for the command', { ...NOTICE, command: 'acme update' }],
  ['an empty program', { ...NOTICE, command: [''] }],
  ['a plain http link', { ...NOTICE, releaseUrl: 'http://acme.example/' }],
  ['a script link', { ...NOTICE, releaseUrl: 'javascript:alert(1)' }],
  ['a command that reads differently than it runs', { ...NOTICE, command: ['/acme', '\u202eh-'] }],
  ['a line break in the command', { ...NOTICE, command: ['/acme', 'a\nb'] }],
  ['a program that a shell could take for its own', { ...NOTICE, command: ['exec', '/acme'] }],
  ['a command too long to read', { ...NOTICE, command: ['/acme', 'x'.repeat(1_000)] }],
  ['an emoji style in the command', { ...NOTICE, command: ['/acme', 'a\ufe0f'] }],
  ...['\u061c', '\u00ad', '\u180e', '\u3164', '\u{e0041}', '\ud800'].map(
    (unseen): [string, object] => [
      `unseen text (${unseen.codePointAt(0)?.toString(16)})`,
      { ...NOTICE, command: ['/acme', `a${unseen}b`] }
    ]
  ),
  ['too much text', { ...NOTICE, notes: 'x'.repeat(70_000) }]
])('ignores %s and says so once', async (_name, value) => {
  await put(value)
  expect(await files.notices()).toEqual([])
  expect(await files.notices()).toEqual([])
  expect(logged).toHaveLength(1)
})

it('keeps an emoji in a name', async () => {
  await put({ ...NOTICE, name: 'Acme \u2764\ufe0f' })
  expect(await files.notices()).toHaveLength(1)
})

it('ignores progress whose label hides text', async () => {
  const progress = { step: 1, steps: 2, state: 'running', updatedAt: '2026-12-24T12:00:00Z' }
  const path = await put({ ...progress, label: 'Installing' }, 'acme-tools.progress.json')
  expect(await files.progress(path)).toMatchObject({ label: 'Installing' })
  await put({ ...progress, label: 'Install\u202eing' }, 'acme-tools.progress.json')
  expect(await files.progress(path)).toBeNull()
})

it('refuses on Windows what PowerShell could pass on changed', () => {
  const problem = (...command: string[]) => updateCommandProblem(command, 'win32')
  expect(problem('C:\\acme\\acme.exe', 'update', 'a & b', 'C:\\my dir\\')).toBeNull()
  expect(problem('C:\\acme\\acme.cmd', '1.0&calc')).toBe('windows-program')
  expect(problem('C:\\acme\\acme')).toBe('windows-program')
  for (const argument of ['', '--%', 'say "hi"']) {
    expect(problem('C:\\acme\\acme.exe', argument)).toBe('windows-arguments')
  }
  expect(updateCommandProblem(['/opt/acme', ''], 'linux')).toBeNull()
})

const posix = it.skipIf(process.platform === 'win32')

posix.each([0o620, 0o602, 0o666])('ignores a file others can write (%o)', async (mode) => {
  await put(NOTICE, 'acme-tools.json', mode)
  expect(await files.notices()).toEqual([])
  expect(logged[0]).toContain('writable')
})

posix('ignores every file in a folder others can write', async () => {
  await put(NOTICE)
  await chmod(folder, 0o777)
  expect(await files.notices()).toEqual([])
  expect(await files.notice('acme-tools')).toBeNull()
})

posix("ignores another user's file", async () => {
  await put(NOTICE)
  const own = process.getuid!()
  vi.spyOn(process, 'getuid').mockReturnValue(own + 1)
  expect(await files.notice('acme-tools')).toBeNull()
  expect(logged[0]).toContain('another user')
})

posix('ignores a link, even to a good file, and does not hang on a pipe', async () => {
  const target = await put(NOTICE, 'elsewhere')
  await symlink(target, join(folder, 'acme-tools.json'))
  execFileSync('mkfifo', ['-m', '600', join(folder, 'pipe.json')])
  expect(await files.notices()).toEqual([])
  expect(logged.join('\n')).toContain('it is a link')
  expect(logged.join('\n')).toContain('not a regular file')
})
