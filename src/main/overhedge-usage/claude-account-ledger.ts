// Overhedge: which Claude config folder (account home) each Claude session ran under, learned from
// Claude's own hooks. Claude transcripts carry no account, and every managed account home links
// its `projects/` to the default home, so the transcript files cannot tell accounts apart; the hook's
// `transcript_path` still names the folder Claude was started with (`$CLAUDE_CONFIG_DIR`).
// Written by the hook server's process, read by the usage service (same userData folder).
// See OVERHEDGE.md, "Stats & Usage: period, all computers, accounts".
import { readFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import * as z from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

export const CLAUDE_ACCOUNT_LEDGER_FILE = 'overhedge-claude-account-ledger.json'
const LEDGER_VERSION = 1
/** Oldest sessions go first past this; ~150 bytes each. */
export const MAX_LEDGER_ENTRIES = 20_000
/** A session seen again within this window does not dirty the file. */
const LAST_SEEN_STEP_MS = 60_000
const WRITE_DEBOUNCE_MS = 5_000

export type ClaudeAccountLedgerEntry = {
  /** Claude's session id from the hook. */
  id: string
  /** The transcript file's name without `.jsonl`; recent Claude builds name it differently. */
  file: string | null
  /** The config folder Claude ran under (absolute, as Claude reported it). */
  home: string
  firstSeenAt: number
  lastSeenAt: number
}

export type ClaudeAccountLedgerFile = {
  version: number
  startedAt: number
  entries: ClaudeAccountLedgerEntry[]
}

/** `<home>/projects/<encoded-cwd>/<file>.jsonl` -> its parts; any other shape -> null. */
export function parseClaudeTranscriptPath(
  transcriptPath: string
): { home: string; file: string } | null {
  if (!isAbsolute(transcriptPath) || !transcriptPath.endsWith('.jsonl')) {
    return null
  }
  const full = resolve(transcriptPath)
  const projectsDir = dirname(dirname(full))
  if (basename(projectsDir) !== 'projects') {
    return null
  }
  return { home: dirname(projectsDir), file: basename(full, '.jsonl') }
}

const LedgerEntrySchema = lazyZodSchema(() =>
  z.object({
    id: z.string(),
    file: z.string().nullable(),
    home: z.string(),
    firstSeenAt: z.number(),
    lastSeenAt: z.number()
  })
)

const LedgerFileSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(LEDGER_VERSION),
    startedAt: z.number(),
    entries: z.array(z.unknown())
  })
)

/** Tolerant: a missing, torn or foreign file reads as an empty ledger; bad rows are dropped. */
export function parseClaudeAccountLedger(text: string | null): ClaudeAccountLedgerFile | null {
  if (!text) {
    return null
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  const parsed = LedgerFileSchema.safeParse(json)
  if (!parsed.success) {
    return null
  }
  const entries: ClaudeAccountLedgerEntry[] = []
  for (const row of parsed.data.entries) {
    const entry = LedgerEntrySchema.safeParse(row)
    if (entry.success) {
      entries.push(entry.data)
    }
  }
  return { version: LEDGER_VERSION, startedAt: parsed.data.startedAt, entries }
}

export async function readClaudeAccountLedger(
  userDataPath: string
): Promise<ClaudeAccountLedgerFile | null> {
  try {
    return parseClaudeAccountLedger(
      await readFile(join(userDataPath, CLAUDE_ACCOUNT_LEDGER_FILE), 'utf8')
    )
  } catch {
    return null
  }
}

export type ClaudeAccountLedgerIo = {
  read(): Promise<string | null>
  write(contents: string): Promise<void>
  now(): number
  schedule(fn: () => void, ms: number): void
}

export class ClaudeAccountLedger {
  private file: ClaudeAccountLedgerFile | null = null
  private loading: Promise<void> | null = null
  /** Hooks seen before the file was read; applied once it is. */
  private pending: { sessionId: string; home: string; file: string; at: number }[] = []
  private readonly byKey = new Map<string, ClaudeAccountLedgerEntry>()
  private writeScheduled = false

  constructor(private readonly io: ClaudeAccountLedgerIo) {}

  /** One Claude hook: its session id and transcript path. Cheap when nothing changed. */
  record(sessionId: string, transcriptPath: string): void {
    const parsed = parseClaudeTranscriptPath(transcriptPath)
    if (!parsed || !sessionId) {
      return
    }
    const seen = { sessionId, home: parsed.home, file: parsed.file, at: this.io.now() }
    if (!this.file) {
      this.pending.push(seen)
      void this.whenLoaded()
      return
    }
    if (this.apply(this.file, seen)) {
      this.scheduleWrite()
    }
  }

  whenLoaded(): Promise<void> {
    this.loading ??= this.io
      .read()
      .catch(() => null)
      .then((text) => {
        const file = parseClaudeAccountLedger(text) ?? {
          version: LEDGER_VERSION,
          startedAt: this.io.now(),
          entries: []
        }
        for (const entry of file.entries) {
          this.byKey.set(`${entry.id}\u0000${entry.home}`, entry)
        }
        this.file = file
        const changed = this.pending.map((seen) => this.apply(file, seen)).some(Boolean)
        this.pending = []
        if (changed) {
          this.scheduleWrite()
        }
      })
    return this.loading
  }

  /** Empty until loaded. */
  entries(): readonly ClaudeAccountLedgerEntry[] {
    return this.file?.entries ?? []
  }

  async flush(): Promise<void> {
    if (this.file) {
      await this.io.write(JSON.stringify(this.file))
    }
  }

  private apply(
    file: ClaudeAccountLedgerFile,
    seen: { sessionId: string; home: string; file: string; at: number }
  ): boolean {
    const key = `${seen.sessionId}\u0000${seen.home}`
    const existing = this.byKey.get(key)
    if (existing) {
      if (seen.at - existing.lastSeenAt < LAST_SEEN_STEP_MS) {
        return false
      }
      existing.lastSeenAt = seen.at
      return true
    }
    const entry: ClaudeAccountLedgerEntry = {
      id: seen.sessionId,
      file: seen.file === seen.sessionId ? null : seen.file,
      home: seen.home,
      firstSeenAt: seen.at,
      lastSeenAt: seen.at
    }
    file.entries.push(entry)
    this.byKey.set(key, entry)
    this.trim(file)
    return true
  }

  private trim(file: ClaudeAccountLedgerFile): void {
    if (file.entries.length <= MAX_LEDGER_ENTRIES) {
      return
    }
    file.entries.sort((a, b) => a.lastSeenAt - b.lastSeenAt)
    for (const dropped of file.entries.splice(0, file.entries.length - MAX_LEDGER_ENTRIES)) {
      this.byKey.delete(`${dropped.id}\u0000${dropped.home}`)
    }
  }

  private scheduleWrite(): void {
    if (this.writeScheduled) {
      return
    }
    this.writeScheduled = true
    this.io.schedule(() => {
      this.writeScheduled = false
      this.flush().catch((error: unknown) => {
        console.warn('[overhedge-usage] Could not save the Claude account ledger:', error)
      })
    }, WRITE_DEBOUNCE_MS)
  }
}

export type LedgerSession = { sessionId: string; lastTimestamp: string }

/**
 * The folder a session ran under: its only home, or, when it moved between accounts, the one it was
 * last seen under at or before the session's last turn. Null when the ledger never saw it.
 */
export function ledgerHomeForSession(
  session: LedgerSession,
  bySession: ReadonlyMap<string, readonly ClaudeAccountLedgerEntry[]>
): string | null {
  const candidates = bySession.get(session.sessionId)
  if (!candidates || candidates.length === 0) {
    return null
  }
  if (candidates.length === 1) {
    return candidates[0].home
  }
  const at = Date.parse(session.lastTimestamp)
  const started = candidates.filter((entry) => Number.isNaN(at) || entry.firstSeenAt <= at)
  const pool = started.length > 0 ? started : candidates
  return pool.reduce((best, entry) => (entry.firstSeenAt > best.firstSeenAt ? entry : best)).home
}

export function indexLedgerBySession(
  entries: readonly ClaudeAccountLedgerEntry[]
): Map<string, ClaudeAccountLedgerEntry[]> {
  const bySession = new Map<string, ClaudeAccountLedgerEntry[]>()
  const add = (key: string, entry: ClaudeAccountLedgerEntry): void => {
    const list = bySession.get(key)
    if (!list) {
      bySession.set(key, [entry])
    } else if (!list.some((other) => other.home === entry.home)) {
      list.push(entry)
    }
  }
  for (const entry of entries) {
    add(entry.id, entry)
    if (entry.file) {
      add(entry.file, entry)
    }
  }
  return bySession
}
