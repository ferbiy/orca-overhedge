// Runs the real swap helper against a temp folder: it must never leave the user without an app.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FORK_UPDATE_SWAP_SCRIPT, forkSwapArgs, type ForkSwapMode } from './fork-update-swap-script'

let root: string | null = null
afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true })
  }
  root = null
})

function exitedPid(): number {
  const child = spawnSync('true')
  return child.pid ?? 999_999
}

function setup(mode: ForkSwapMode) {
  root = mkdtempSync(join(tmpdir(), 'oh-swap-'))
  const apps = join(root, 'Applications')
  const staging = join(root, 'staging')
  const data = join(root, 'data')
  const backups = join(root, 'backups')
  mkdirSync(apps)
  mkdirSync(staging)
  mkdirSync(join(data, 'nested'), { recursive: true })
  mkdirSync(join(backups, 'orca-data-20260101-000000'), { recursive: true })
  writeFileSync(join(data, 'nested', 'chats.json'), 'chats')
  const make = (path: string, text: string) => {
    if (mode === 'mac') {
      mkdirSync(join(path, 'Contents'), { recursive: true })
      writeFileSync(join(path, 'Contents', 'build'), text)
    } else {
      writeFileSync(path, text)
    }
  }
  const ext = mode === 'mac' ? '.app' : '.AppImage'
  const current = join(apps, `Orca${ext}`)
  const previous = join(apps, `Orca-previous${ext}`)
  const incoming = join(staging, `new${ext}`)
  make(current, 'build 82')
  make(previous, 'build 78')
  make(incoming, 'build 83')
  const read = (path: string) =>
    readFileSync(mode === 'mac' ? join(path, 'Contents', 'build') : path, 'utf8')
  const script = join(root, 'swap.sh')
  writeFileSync(script, FORK_UPDATE_SWAP_SCRIPT, { mode: 0o700 })
  const log = join(root, 'logs', 'overhedge-self-update.log')
  const run = (incomingPath = incoming) =>
    spawnSync(
      '/bin/bash',
      [
        script,
        ...forkSwapArgs({
          mode,
          pid: exitedPid(),
          current,
          incoming: incomingPath,
          dataDir: data,
          backupRoot: backups,
          logFile: log,
          staging,
          relaunch: false,
          waitSeconds: 5
        })
      ],
      { encoding: 'utf8' }
    )
  return { current, previous, staging, backups, log, read, run }
}

describe.each(['mac', 'appimage'] as const)('fork update swap helper (%s)', (mode) => {
  it('installs the new build, keeps one previous build and one data backup', () => {
    const t = setup(mode)
    expect(t.run().status).toBe(0)
    expect(t.read(t.current)).toBe('build 83')
    expect(t.read(t.previous)).toBe('build 82')
    expect(existsSync(t.staging)).toBe(false)
    const backups = readdirSync(t.backups)
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatch(/^orca-data-\d{8}-\d{6}$/)
    expect(readFileSync(join(t.backups, backups[0], 'nested', 'chats.json'), 'utf8')).toBe('chats')
    expect(readFileSync(t.log, 'utf8')).toContain('installed the new build')
  })

  it('changes nothing when the new build is missing', () => {
    const t = setup(mode)
    expect(t.run(join(t.staging, 'gone')).status).toBe(1)
    expect(t.read(t.current)).toBe('build 82')
    expect(t.read(t.previous)).toBe('build 78')
  })
})

describe('fork update swap helper waiting', () => {
  it('waits for Orca to quit before touching anything', () => {
    const t = setup('appimage')
    const sleeper = execFileSync('/bin/bash', ['-c', 'sleep 3 >/dev/null 2>&1 & echo $!'], {
      encoding: 'utf8'
    }).trim()
    const args = forkSwapArgs({
      mode: 'appimage',
      pid: Number(sleeper),
      current: t.current,
      incoming: join(t.staging, 'new.AppImage'),
      dataDir: join(t.staging, 'no-data'),
      backupRoot: t.backups,
      logFile: t.log,
      staging: t.staging,
      relaunch: false,
      waitSeconds: 30
    })
    const result = spawnSync('/bin/bash', [join(root ?? '', 'swap.sh'), ...args])
    expect(result.status).toBe(0)
    const waited = /Orca quit after (\d+) s/.exec(readFileSync(t.log, 'utf8'))?.[1]
    expect(Number(waited)).toBeGreaterThanOrEqual(1)
    expect(t.read(t.current)).toBe('build 83')
  })
})
