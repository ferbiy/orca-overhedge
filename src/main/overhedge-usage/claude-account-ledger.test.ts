import { describe, expect, it } from 'vitest'
import {
  ClaudeAccountLedger,
  MAX_LEDGER_ENTRIES,
  indexLedgerBySession,
  ledgerHomeForSession,
  parseClaudeAccountLedger,
  parseClaudeTranscriptPath,
  type ClaudeAccountLedgerEntry
} from './claude-account-ledger'

const WORK = '/data/claude-profiles/aaaa/home'
const SYSTEM = '/home/me/.claude'
const path = (home: string, file: string): string => `${home}/projects/-repo/${file}.jsonl`

function harness(initial: string | null = null) {
  let clock = 1_000
  const writes: string[] = []
  const timers: (() => void)[] = []
  const ledger = new ClaudeAccountLedger({
    read: async () => initial,
    write: async (contents) => {
      writes.push(contents)
    },
    now: () => clock,
    schedule: (fn) => timers.push(fn)
  })
  return {
    ledger,
    writes,
    advance: (ms: number) => {
      clock += ms
    },
    runTimers: async () => {
      timers.splice(0).forEach((fn) => fn())
      await Promise.resolve()
    }
  }
}

describe('parseClaudeTranscriptPath', () => {
  it('reads the config folder and file of a Claude transcript', () => {
    expect(parseClaudeTranscriptPath(path(WORK, 'abc'))).toEqual({ home: WORK, file: 'abc' })
  })

  it('ignores relative paths, subagent logs and Codex rollouts', () => {
    expect(parseClaudeTranscriptPath('projects/-repo/a.jsonl')).toBeNull()
    expect(parseClaudeTranscriptPath(`${WORK}/projects/-repo/abc/subagents/x.jsonl`)).toBeNull()
    expect(
      parseClaudeTranscriptPath('/home/me/.codex/sessions/2026/12/02/rollout.jsonl')
    ).toBeNull()
  })
})

describe('ClaudeAccountLedger', () => {
  it('records each session and folder once, also before the file is read, and writes after the debounce', async () => {
    const h = harness()
    h.ledger.record('s1', path(WORK, 's1'))
    expect(h.ledger.entries()).toHaveLength(0)
    await h.ledger.whenLoaded()
    h.ledger.record('s1', path(WORK, 's1'))
    expect(h.ledger.entries()).toHaveLength(1)
    expect(h.writes).toHaveLength(0)
    await h.runTimers()
    const saved = parseClaudeAccountLedger(h.writes[0])
    expect(saved?.entries).toEqual([
      { id: 's1', file: null, home: WORK, firstSeenAt: 1_000, lastSeenAt: 1_000 }
    ])
  })

  it('keeps a session that moved accounts under both folders and moves lastSeen slowly', async () => {
    const h = harness()
    await h.ledger.whenLoaded()
    h.ledger.record('s1', path(SYSTEM, 'file-1'))
    h.advance(30_000)
    h.ledger.record('s1', path(SYSTEM, 'file-1'))
    expect(h.ledger.entries()[0].lastSeenAt).toBe(1_000)
    h.advance(60_000)
    h.ledger.record('s1', path(SYSTEM, 'file-1'))
    h.ledger.record('s1', path(WORK, 'file-1'))
    const entries = h.ledger.entries()
    expect(entries.map((entry) => entry.home)).toEqual([SYSTEM, WORK])
    expect(entries[0]).toMatchObject({ file: 'file-1', lastSeenAt: 91_000 })
  })

  it('loads an existing ledger and drops the oldest past the cap', async () => {
    const entries = Array.from({ length: MAX_LEDGER_ENTRIES }, (_, index) => ({
      id: `s${index}`,
      file: null,
      home: WORK,
      firstSeenAt: index,
      lastSeenAt: index
    }))
    const h = harness(JSON.stringify({ version: 1, startedAt: 5, entries }))
    h.ledger.record('new', path(WORK, 'new'))
    await h.ledger.whenLoaded()
    expect(h.ledger.entries()).toHaveLength(MAX_LEDGER_ENTRIES)
    expect(h.ledger.entries().some((entry) => entry.id === 's0')).toBe(false)
    expect(h.ledger.entries().some((entry) => entry.id === 'new')).toBe(true)
  })

  it('reads a torn or foreign file as empty', () => {
    expect(parseClaudeAccountLedger('{"version":1,')).toBeNull()
    expect(parseClaudeAccountLedger('{"version":9,"startedAt":1,"entries":[]}')).toBeNull()
    expect(
      parseClaudeAccountLedger('{"version":1,"startedAt":1,"entries":[{"id":3},null]}')?.entries
    ).toEqual([])
  })
})

describe('ledgerHomeForSession', () => {
  const entry = (
    id: string,
    home: string,
    firstSeenAt: number,
    file: string | null = null
  ): ClaudeAccountLedgerEntry => ({ id, file, home, firstSeenAt, lastSeenAt: firstSeenAt })

  it('matches by session id or by transcript file name', () => {
    const index = indexLedgerBySession([entry('hook-id', WORK, 10, 'file-id')])
    expect(ledgerHomeForSession({ sessionId: 'hook-id', lastTimestamp: '' }, index)).toBe(WORK)
    expect(ledgerHomeForSession({ sessionId: 'file-id', lastTimestamp: '' }, index)).toBe(WORK)
    expect(ledgerHomeForSession({ sessionId: 'other', lastTimestamp: '' }, index)).toBeNull()
  })

  it('picks the folder a moved session was last under by its last turn', () => {
    const index = indexLedgerBySession([
      entry('s', SYSTEM, Date.parse('2026-12-01T00:00:00Z')),
      entry('s', WORK, Date.parse('2026-12-02T00:00:00Z'))
    ])
    expect(
      ledgerHomeForSession({ sessionId: 's', lastTimestamp: '2026-12-01T12:00:00Z' }, index)
    ).toBe(SYSTEM)
    expect(
      ledgerHomeForSession({ sessionId: 's', lastTimestamp: '2026-12-02T12:00:00Z' }, index)
    ).toBe(WORK)
  })
})
