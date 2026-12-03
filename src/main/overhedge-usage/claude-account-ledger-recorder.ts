// Overhedge: the hook server's slot into the Claude account ledger (claude-account-ledger.ts).
// Called once per accepted Claude hook; never throws into hook handling.
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { CLAUDE_ACCOUNT_LEDGER_FILE, ClaudeAccountLedger } from './claude-account-ledger'
import { getClaudeObservedConfigDirs } from '../claude-accounts/profiles/routing/claude-profile-installed-router'

let ledger: ClaudeAccountLedger | null = null

function userDataPath(): string | null {
  try {
    return getAppEnvironment().getPath('userData')
  } catch {
    // No app environment (unit tests of the hook server): nothing to record into.
    return null
  }
}

function hostLedger(): ClaudeAccountLedger | null {
  if (!ledger) {
    const dataPath = userDataPath()
    if (!dataPath) {
      return null
    }
    const filePath = join(dataPath, CLAUDE_ACCOUNT_LEDGER_FILE)
    ledger = new ClaudeAccountLedger({
      read: () => readFile(filePath, 'utf8').catch(() => null),
      write: async (contents) => {
        // Temp file + rename, so the usage service never reads a torn ledger.
        const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`
        try {
          await writeFile(temporary, contents, { encoding: 'utf8', mode: 0o600 })
          await rename(temporary, filePath)
        } finally {
          await rm(temporary, { force: true }).catch(() => undefined)
        }
      },
      now: () => Date.now(),
      schedule: (fn, ms) => {
        const timer = setTimeout(fn, ms)
        timer.unref?.()
      }
    })
  }
  return ledger
}

type HookSession = { id?: unknown; transcriptPath?: unknown } | undefined

/** Records which config folder a Claude session runs under, from a hook's provider session. */
export function recordOverhedgeClaudeSession(providerSession: HookSession): void {
  try {
    const id = providerSession?.id
    const transcriptPath = providerSession?.transcriptPath
    if (typeof id === 'string' && typeof transcriptPath === 'string') {
      hostLedger()?.record(id, transcriptPath)
    }
  } catch (error) {
    console.warn('[overhedge-usage] Could not record the Claude session account:', error)
  }
}

/** Upstream's transcript-path observation, then our ledger record. One call in the hook server
 *  keeps server-ingest-normalization.ts within its 300-line cap (since 1.4.287). */
export function observeClaudeTranscript(
  transcriptPath: string,
  providerSession: HookSession
): void {
  getClaudeObservedConfigDirs()?.observeTranscriptPath(transcriptPath)
  recordOverhedgeClaudeSession(providerSession)
}
