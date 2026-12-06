// Overhedge: the desktop's import of a chat-addressed item and the roster it names on its pulls.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import { PeerMailClientAsksPull } from '../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import type { OpenChatRow } from '../../shared/chat-mentions/open-chat-contracts'
import { clientChatRowsOf } from '../../shared/chat-routing/client-chat-roster-contract'
import { importClientChatAsk } from './client-chat-import'
import { clientChatRosterParams } from './client-chat-roster'
import { listClientChatGrants, setClientChatServerAllowed } from './client-chat-grant'
import { memoryOverhedgeGrantStore, setOverhedgeGrantStoreForTests } from './overhedge-grants'

const SERVER = { serverKey: 'fingerprint_s', environmentId: 'env_s' }
const ITEM = { conversationId: 'peerconv_1', messageId: 'msg_1' }
const ASK = { to: 'orca_session_id:macchat-0001', subject: 'Release ready?' }

const row = (address: string, updatedAt: number): OpenChatRow => ({
  address,
  kind: 'chat',
  agent: 'claude',
  state: 'waiting',
  workspace: 'notes',
  repo: 'secret-repo',
  title: 'Notes',
  userName: 'Notes',
  claudePeer: true,
  chatSessionId: 'local-only',
  updatedAt
})

describe('the desktop side of server → Mac chat mail', () => {
  let dir: string
  let db: OrchestrationDb

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-client-chat-import-'))
    db = new OrchestrationDb(join(dir, 'computer.db'))
    // The grant store as it will be once the feature returns (hidden since 1.4.291).
    setOverhedgeGrantStoreForTests(memoryOverhedgeGrantStore())
  })

  afterEach(() => {
    setOverhedgeGrantStoreForTests(null)
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('leaves bot items to upstream', async () => {
    const store = vi.fn()
    const decline = vi.fn()
    expect(
      await importClientChatAsk(
        db,
        SERVER,
        ITEM,
        { to: 'bot:Docs', subject: 's' },
        { store, decline }
      )
    ).toBe(false)
    expect(store).not.toHaveBeenCalled()
    expect(decline).not.toHaveBeenCalled()
  })

  it('declines chat mail from a server no person here allowed, and stores nothing', async () => {
    const store = vi.fn()
    const decline = vi.fn()
    expect(await importClientChatAsk(db, SERVER, ITEM, ASK, { store, decline })).toBe(true)
    expect(store).not.toHaveBeenCalled()
    expect(decline).toHaveBeenCalledWith({ ...ITEM, ...ASK })
  })

  it("stores it as the chat's mail once allowed", async () => {
    setClientChatServerAllowed(db, SERVER, true)
    const store = vi.fn(async () => true)
    const decline = vi.fn()
    expect(await importClientChatAsk(db, SERVER, ITEM, ASK, { store, decline })).toBe(true)
    expect(store).toHaveBeenCalledOnce()
    expect(decline).not.toHaveBeenCalled()
  })

  it('declines when the chat is gone, but retries anything else', async () => {
    setClientChatServerAllowed(db, SERVER, true)
    const decline = vi.fn()
    const gone = vi.fn(async () => {
      throw new OrchestrationError('recipient_not_found', 'No such chat.')
    })
    expect(await importClientChatAsk(db, SERVER, ITEM, ASK, { store: gone, decline })).toBe(true)
    expect(decline).toHaveBeenCalledOnce()

    const flaky = vi.fn(async () => {
      throw new Error('database is locked')
    })
    await expect(
      importClientChatAsk(db, SERVER, ITEM, ASK, { store: flaky, decline: vi.fn() })
    ).rejects.toThrow('database is locked')
  })

  it('keeps the allowance by server key, off without forgetting the server', () => {
    setClientChatServerAllowed(db, SERVER, true)
    setClientChatServerAllowed(db, SERVER, false)
    expect(listClientChatGrants(db)).toEqual([{ ...SERVER, allowed: false }])
  })

  it('names no chats to a server not allowed, and the newest open chats to one that is', async () => {
    const runtime = { bots: {} }
    expect(clientChatRosterParams(runtime, db, null)).toEqual({})
    expect(clientChatRosterParams(runtime, db, SERVER)).toEqual({
      chats: { allowed: false, rows: [] }
    })

    setClientChatServerAllowed(db, SERVER, true)
    const reader = vi.fn(async () => [
      row('orca_session_id:older-chat-0001', 1),
      row('term_abc', 3),
      row('bot:not-a-chat', 2)
    ])
    // The first pull starts the read; the next one carries what it found.
    expect(clientChatRosterParams(runtime, db, SERVER, { reader, now: 100_000 })).toEqual({
      chats: { allowed: true, rows: [] }
    })
    await vi.waitFor(() => expect(reader).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 0))
    const { chats } = clientChatRosterParams(runtime, db, SERVER, { reader, now: 100_001 })
    expect(clientChatRowsOf(chats?.rows ?? []).map((entry) => entry.address)).toEqual([
      'term_abc',
      'orca_session_id:older-chat-0001'
    ])
    // Nothing that only means something on this computer leaves it.
    expect(JSON.stringify(chats)).not.toMatch(/secret-repo|local-only|claudePeer/)
    // Read at most every 10 s.
    expect(reader).toHaveBeenCalledOnce()

    // The server reads the field; an older server drops it, a malformed one never drops the pull.
    const wire = { session: 's', installationId: 'i', name: 'Mac', chats }
    expect(PeerMailClientAsksPull.parse(wire).chats?.rows).toHaveLength(2)
    expect(PeerMailClientAsksPull.parse({ ...wire, chats: { rows: 1 } }).chats).toBeUndefined()
  })
})

describe('server -> Mac chat mail while hidden (since 1.4.291)', () => {
  let dir: string
  let db: OrchestrationDb

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-client-chat-hidden-'))
    db = new OrchestrationDb(join(dir, 'computer.db'))
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('allows no server, keeps no grant, and declines chat mail without storing it', async () => {
    expect(() => setClientChatServerAllowed(db, SERVER, true)).toThrow(/cannot do this yet/)
    expect(listClientChatGrants(db)).toEqual([])
    expect(clientChatRosterParams({ bots: {} }, db, SERVER)).toEqual({
      chats: { allowed: false, rows: [] }
    })
    const decline = vi.fn()
    const store = vi.fn()
    expect(await importClientChatAsk(db, SERVER, ITEM, ASK, { decline, store })).toBe(true)
    expect(decline).toHaveBeenCalledTimes(1)
    expect(store).not.toHaveBeenCalled()
    expect(db.db.prepare('SELECT COUNT(*) AS n FROM paired_server_allowances').get()).toEqual({
      n: 0
    })
  })
})
