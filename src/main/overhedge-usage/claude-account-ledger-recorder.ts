// Overhedge: the hook server's slot into the Claude account ledger (claude-account-ledger.ts).
// Called once per accepted Claude hook; never throws into hook handling.
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'
import { CLAUDE_ACCOUNT_LEDGER_FILE, ClaudeAccountLedger } from './claude-account-ledger'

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
      read: () => {
        try {
          return readFileSync(filePath, 'utf8')
        } catch {
          return null
        }
      },
      write: (contents) => writeFileAtomically(filePath, contents, { mode: 0o600 }),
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
