import { fstatSync } from 'node:fs'
import { afterEach, expect, it } from 'vitest'
import { ServeReadinessPublisher, type ServeReadiness } from './serve-readiness'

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
it('keeps the pairing offer out of the journal and in every other stdout', async () => {
  const stdout = fstatSync(1)
  process.env.JOURNAL_STREAM = `${stdout.dev}:${stdout.ino}`
  for (const mode of ['human', 'json'] as const) {
    const journal = await publish(mode)
    expect(journal).not.toContain('SECRETCODE')
    expect(journal).toContain('orca pair')
  }
  process.env.JOURNAL_STREAM = `${stdout.dev}:${stdout.ino + 1}`
  expect(await publish('json')).toContain('SECRETCODE')
})
