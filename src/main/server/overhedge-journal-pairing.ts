// Overhedge: an orcad or Electron `--serve` that systemd starts directly writes its readiness
// straight to the journal, past the CLI's redactor. systemd names the journal stream in
// JOURNAL_STREAM (dev:inode); only a stdout that is that stream hides the offer. Desktop-managed
// readiness files, CLI pipes, terminals and recipe JSON keep it: their readers pair with it.
import { fstat } from 'node:fs'
import type { ServeReadiness, ServeReadinessOutput } from './serve-readiness'

const JOURNAL_PAIRING_GUIDANCE =
  'Pairing URL: orca://pair?code=<hidden from the system journal>. Run `orca pair` here for the full link (`orca pair --mobile` for a phone QR), or pair from the desktop app.'

export function isStdoutJournalStream(
  env: NodeJS.ProcessEnv = process.env,
  fd: number = 1
): Promise<boolean> {
  const match = /^(\d+):(\d+)$/u.exec(env.JOURNAL_STREAM?.trim() ?? '')
  if (!match) {
    return Promise.resolve(false)
  }
  return new Promise((resolve) => {
    fstat(fd, { bigint: true }, (error, stats) => {
      resolve(!error && stats.dev === BigInt(match[1]) && stats.ino === BigInt(match[2]))
    })
  })
}

export async function hidePairingFromJournal(
  readiness: ServeReadiness,
  output: ServeReadinessOutput
): Promise<ServeReadiness> {
  if (
    output.mode === 'recipe-json' ||
    !readiness.pairing.available ||
    !(await isStdoutJournalStream())
  ) {
    return readiness
  }
  return {
    ...readiness,
    pairing: {
      available: false,
      reason: 'hidden',
      guidance: JOURNAL_PAIRING_GUIDANCE
    }
  }
}
