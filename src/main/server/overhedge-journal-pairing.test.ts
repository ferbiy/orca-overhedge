import { closeSync, fstatSync, mkdtempSync, openSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { ServeReadinessPublisher, type ServeReadiness } from './serve-readiness'
import { isStdoutPublicLog } from './overhedge-journal-pairing'

const previous = process.env.JOURNAL_STREAM
afterEach(() => {
  if (previous === undefined) {
    delete process.env.JOURNAL_STREAM
  } else {
    process.env.JOURNAL_STREAM = previous
  }
})

const READY: ServeReadiness = {
  runtimeId: 'rt',
  boundEndpoint: 'ws://0.0.0.0:6768',
  advertisedEndpoint: 'ws://10.0.0.2:6768',
  managedWslCliReconciliation: 'settled',
  pairing: {
    available: true,
    url: 'orca://pair?code=SECRETCODE',
    endpoint: 'ws://10.0.0.2:6768',
    deviceId: 'device',
    webClientUrl: 'https://host/web#pairing=SECRETCODE',
    scope: 'runtime',
    qr: null
  }
}

async function publish(mode: 'human' | 'json'): Promise<string> {
  let written = ''
  await new ServeReadinessPublisher(async (output) => {
    written += output
  }).publish(READY, { mode })
  return written
}

// A unit that starts orcad directly has its stdout on the journal stream systemd names.
it('keeps the pairing offer out of the journal', async () => {
  const stdout = fstatSync(1)
  process.env.JOURNAL_STREAM = `${stdout.dev}:${stdout.ino}`
  for (const mode of ['human', 'json'] as const) {
    const journal = await publish(mode)
    expect(journal).not.toContain('SECRETCODE')
    expect(journal).toContain('orca pair')
  }
})

// `nohup orcad > log` or StandardOutput=append: is a regular file; a managed slot's readiness
// file is read by the desktop to pair.
it('treats a regular-file stdout as a log unless the launch is desktop-managed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ovh-readiness-'))
  const file = openSync(join(dir, 'serve.log'), 'w')
  try {
    expect(await isStdoutPublicLog({}, file)).toBe(true)
    expect(
      await isStdoutPublicLog({ ORCA_ORCAD_MANAGED_ACTIVATION_ROOT: '/srv/activation' }, file)
    ).toBe(false)
  } finally {
    closeSync(file)
    rmSync(dir, { recursive: true, force: true })
  }
})
