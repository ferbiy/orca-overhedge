import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { UpdateNoticeTool } from '#shared/update-notices/update-notice-contract'
import { UpdateNoticeFiles } from './update-notice-files'
import type { UpdateRunTerminals } from './update-notice-run-terminal'
import { UpdateNoticeRuns } from './update-notice-runs'

const posix = it.skipIf(process.platform === 'win32')

let root: string
let notices: string
let shells: ChildProcess[]
let shellConnected: boolean
let typed: unknown[]
/** A stand-in for the terminal host: the command really runs, in a shell of its own. */
let terminals: UpdateRunTerminals
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-update-runs-'))
  notices = join(root, 'notices')
  await mkdir(notices, { mode: 0o700 })
  shells = []
  shellConnected = false
  typed = []
  const fake = {
    parts: {
      launches: {
        createTerminal: async (_workspace: string, { command }: { command: string }) => {
          shells.push(spawn('sh', ['-c', command], { stdio: 'ignore', detached: true }))
          return { handle: `t${shells.length}`, paneKey: null, ptyId: `p${shells.length}` }
        }
      },
      tabClose: { closeTerminal: async () => {} },
      input: {
        sendTerminal: async (handle: string, action: object) => {
          typed.push([handle, action])
          return { handle, accepted: true, bytesWritten: 1 }
        }
      },
      queries: {
        resolveTerminalPane: () => ({ handle: 't1', ptyId: 'p1', connected: shellConnected })
      }
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only what a run uses.
  terminals = fake as unknown as UpdateRunTerminals
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const shell of shells) {
    if (shell.pid && shell.exitCode === null && shell.signalCode === null) {
      process.kill(-shell.pid, 'SIGKILL')
    }
  }
  await rm(root, { recursive: true, force: true })
})

async function put(name: string, value: unknown): Promise<void> {
  await writeFile(join(notices, name), JSON.stringify(value))
  await chmod(join(notices, name), 0o600)
}

const progress = (state: string, more: object = {}) => ({
  step: 2,
  steps: 2,
  label: 'Restarting',
  state,
  updatedAt: '2100-01-01T00:00:00Z',
  ...more
})

/** Shell text that writes a file as a tool's command would. */
const writes = (name: string, value: unknown): string =>
  `umask 077; printf '%s' '${JSON.stringify(value)}' > '${join(notices, name)}'; `

async function offer(script: string, more: object = {}) {
  const command = ['/bin/sh', '-c', script, 'acme', "it's $HOME"]
  await put('acme-tools.json', {
    schema: 1,
    id: 'acme-tools',
    name: 'Acme Tools',
    installed: '1',
    available: '2',
    updateAvailable: true,
    important: false,
    notes: '',
    command,
    ...more
  })
  return { id: 'acme-tools', available: '2', command }
}

/** A new instance each time, as after an Orca restart. */
const open = (now?: () => number): UpdateNoticeRuns =>
  new UpdateNoticeRuns(join(root, 'runs'), new UpdateNoticeFiles(notices, () => {}), now)

async function ended(): Promise<void> {
  const shell = shells.at(-1)!
  if (shell.exitCode === null && shell.signalCode === null) {
    await once(shell, 'exit')
  }
}

async function tool(): Promise<UpdateNoticeTool> {
  return (await open().tools(terminals))[0]!
}

posix('takes a clean exit as success, passing arguments through untouched', async () => {
  const seen = await offer(`printf '%s' "$1" > '${join(root, 'argument')}'`)
  expect(await open().start(seen, terminals)).toMatchObject({ ok: true })
  await ended()
  expect((await tool()).run).toMatchObject({ outcome: 'succeeded', exitCode: 0 })
  expect(await readFile(join(root, 'argument'), 'utf8')).toBe("it's $HOME")
})

posix('types an answer only while the command offers it', async () => {
  const seen = await offer('sleep 30')
  const started = await open().start(seen, terminals)
  const runId = started.ok ? started.runId : ''
  const choose = (input: string, id = runId) =>
    open().choose({ id: 'acme-tools', runId: id, input }, terminals)
  await put(
    'acme-tools.progress.json',
    progress('running', { choices: [{ label: 'Update now', input: 'now' }] })
  )
  expect((await tool()).run?.choices).toEqual([{ label: 'Update now', input: 'now' }])
  expect(await choose('rm -rf /')).toBe(false)
  expect(await choose('now', '00000000-0000-4000-8000-000000000001')).toBe(false)
  expect(typed).toEqual([])
  expect(await choose('now')).toBe(true)
  expect(typed).toEqual([['t1', { text: 'now', enter: true }]])
  await put('acme-tools.progress.json', progress('running'))
  expect(await choose('now')).toBe(false)
  expect(typed).toHaveLength(1)
})

posix('a failing exit code wins over a progress file that says done', async () => {
  const seen = await offer(`${writes('acme-tools.progress.json', progress('done'))} exit 3`)
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({ outcome: 'failed', exitCode: 3 })
  expect((await tool()).run).not.toHaveProperty('reason')
})

posix('a failed run keeps the reason its command wrote', async () => {
  const cancelled = progress('failed', { label: 'Cancelled, nothing was changed' })
  const seen = await offer(`${writes('acme-tools.progress.json', cancelled)} exit 3`)
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({
    outcome: 'failed',
    reason: 'Cancelled, nothing was changed'
  })
})

posix('a clean exit wins over a progress file that says failed or running', async () => {
  const seen = await offer(writes('acme-tools.progress.json', progress('running')))
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({ outcome: 'succeeded' })
})

posix('a killed terminal is a failure even while progress says running', async () => {
  const seen = await offer('sleep 60')
  await open().start(seen, terminals)
  await put('acme-tools.progress.json', progress('running'))
  await expect
    .poll(async () => (await readdir(join(root, 'runs'))).some((name) => name.endsWith('.pid')))
    .toBe(true)
  expect((await tool()).run).toMatchObject({ outcome: 'running', progress: { step: 2 } })
  const exit = ended()
  process.kill(-shells[0]!.pid!, 'SIGKILL')
  await exit
  // The kill reaches the script after its shell has already exited.
  await expect.poll(async () => (await tool()).run?.outcome).toBe('failed')
  expect((await tool()).run).toMatchObject({ exitCode: null })
})

posix('steps for a person are not plain done, and stay until dismissed', async () => {
  const steps = progress('action-required', { manualSteps: ['from the progress file'] })
  const seen = await offer(writes('acme-tools.progress.json', steps), {
    manualSteps: ['from the notice']
  })
  await open().start(seen, terminals)
  await ended()
  // The tool cleans up after itself before any window asks how the run ended.
  await rm(join(notices, 'acme-tools.progress.json'))
  await rm(join(notices, 'acme-tools.json'))
  const { run, ...shown } = await tool()
  expect(run).toMatchObject({
    outcome: 'action-required',
    manualSteps: ['from the progress file']
  })
  expect(shown).toMatchObject({ installed: '2', updateAvailable: false })
  expect(shown).not.toHaveProperty('command')
  expect((await tool()).run).toEqual(run)
  expect(await open().dismiss('acme-tools', run!.runId, terminals)).toBe(true)
  expect(await open().tools(terminals)).toEqual([])
  expect(await readdir(join(root, 'runs'))).toEqual([])
})

posix('steps given only in the notice are left after a clean exit', async () => {
  const seen = await offer('exit 0', { manualSteps: ['Restart Acme.'] })
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({
    outcome: 'action-required',
    manualSteps: ['Restart Acme.']
  })
})

posix('an empty list in the progress file says that no steps are left', async () => {
  const none = progress('done', { manualSteps: [] })
  const seen = await offer(writes('acme-tools.progress.json', none), {
    manualSteps: ['Restart Acme.']
  })
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({ outcome: 'succeeded', manualSteps: [] })
})

posix('a run that looked lost is taken back when its script starts after all', async () => {
  const seen = await offer('exit 0')
  let typed = ''
  const slow = {
    parts: {
      ...terminals.parts,
      launches: {
        createTerminal: async (_workspace: string, { command }: { command: string }) => {
          typed = command
          return { handle: 't1', paneKey: 'tab:leaf', ptyId: 'p1' }
        }
      }
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only what a run uses.
  terminals = slow as unknown as UpdateRunTerminals
  await open().start(seen, terminals)
  const outcome = async () => {
    const late = (await stat(join(root, 'runs', 'acme-tools.json'))).mtimeMs + 200_000
    return (await open(() => late).tools(terminals))[0]?.run?.outcome
  }
  shellConnected = true
  expect(await outcome()).toBe('running')
  shellConnected = false
  expect(await outcome()).toBe('failed')
  shells.push(spawn('sh', ['-c', typed], { stdio: 'ignore', detached: true }))
  await ended()
  expect(await outcome()).toBe('succeeded')
})

it.runIf(process.platform === 'linux')('setting the clock does not end a live run', async () => {
  const seen = await offer('sleep 60')
  await open(() => 1_000_000).start(seen, terminals)
  await expect
    .poll(async () => (await readdir(join(root, 'runs'))).some((name) => name.endsWith('.pid')))
    .toBe(true)
  expect((await tool()).run?.outcome).toBe('running')
})

posix('steps after a failing exit are still a failure', async () => {
  const seen = await offer(
    `${writes('acme-tools.progress.json', progress('action-required'))} exit 1`,
    { manualSteps: ['from the notice'] }
  )
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({ outcome: 'failed', manualSteps: [] })
})

posix("an earlier run's progress says nothing about this one", async () => {
  const seen = await offer('exit 0')
  await put(
    'acme-tools.progress.json',
    progress('action-required', { updatedAt: '2026-01-01T00:00:00Z' })
  )
  await open().start(seen, terminals)
  await ended()
  expect((await tool()).run).toMatchObject({ outcome: 'succeeded' })
})

posix('runs only what the person saw, once at a time', async () => {
  const seen = await offer('sleep 60')
  expect(
    await open().start({ ...seen, command: [...seen.command, '--force'] }, terminals)
  ).toMatchObject({ ok: false, reason: 'changed' })
  expect(await open().start({ ...seen, available: '1' }, terminals)).toMatchObject({
    ok: false,
    reason: 'changed'
  })
  expect(shells).toHaveLength(0)
  const runs = open()
  const results = await Promise.all([runs.start(seen, terminals), runs.start(seen, terminals)])
  expect(results.map((result) => result.ok)).toEqual([true, false])
  expect(shells).toHaveLength(1)
})

posix(
  'a newer version makes an ended run history, also after the tool installs it itself',
  async () => {
    const seen = await offer('exit 0')
    await open().start(seen, terminals)
    await ended()
    expect((await tool()).run).toMatchObject({ outcome: 'succeeded' })
    await offer('exit 0', { available: '3' })
    expect(await tool()).toMatchObject({ available: '3', run: null })
    await offer('exit 0', { installed: '3', available: '3', updateAvailable: false })
    expect(await tool()).toMatchObject({ installed: '3', run: null })
  }
)

posix('one unreadable run does not hide the other tools', async () => {
  await offer('exit 0')
  await mkdir(join(root, 'runs', 'broken.json'), { recursive: true })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect((await open().tools(terminals)).map(({ id }) => id)).toEqual(['acme-tools'])
})
