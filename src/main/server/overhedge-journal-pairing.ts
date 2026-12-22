// Overhedge: an orcad or Electron `--serve` started directly (systemd, nohup, a service manager)
// writes its readiness straight to a log, past the CLI's redactor. A stdout that is the journal
// stream systemd names in JOURNAL_STREAM (dev:inode), or a regular file (`> log`,
// StandardOutput=append:), hides the offer. Private readers keep it: desktop-managed slots, whose
// readiness file the desktop pairs from (ORCA_ORCAD_MANAGED_ACTIVATION_ROOT), pipes read by a
// parent (the `orca serve` CLI redacts itself; harnesses pair from it), terminals and recipe JSON.
import { fstat } from 'node:fs'
import { ORCAD_MANAGED_ACTIVATION_ROOT_ENV } from '../../shared/remote-runtime/serve-supervisor/orcad-managed-launch-env'
import type { ServeReadiness, ServeReadinessOutput } from './serve-readiness'

const LOG_PAIRING_GUIDANCE =
  'Pairing URL: orca://pair?code=<hidden from the log>. Run `orca pair` here for the full link (`orca pair --mobile` for a phone QR), or pair from the desktop app.'

/** True when stdout is a log (the systemd journal stream or a regular file) and not a managed slot. */
export function isStdoutPublicLog(
  env: NodeJS.ProcessEnv = process.env,
  fd: number = 1
): Promise<boolean> {
  if (env[ORCAD_MANAGED_ACTIVATION_ROOT_ENV]) {
    return Promise.resolve(false)
  }
  const journal = /^(\d+):(\d+)$/u.exec(env.JOURNAL_STREAM?.trim() ?? '')
  return new Promise((resolve) => {
    fstat(fd, { bigint: true }, (error, stats) => {
      if (error) {
        resolve(false)
        return
      }
      const isJournal =
        journal !== null && stats.dev === BigInt(journal[1]) && stats.ino === BigInt(journal[2])
      resolve(isJournal || stats.isFile())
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
    !(await isStdoutPublicLog())
  ) {
    return readiness
  }
  return {
    ...readiness,
    pairing: {
      available: false,
      reason: 'hidden',
      guidance: LOG_PAIRING_GUIDANCE
    }
  }
}
