// Overhedge: the fork's own grant table for Server -> Mac chat mail and the hub relay
// (overhedge-grants.ts, overhedge-chat-grants-sql.ts), which replaced upstream's per-bot allowance
// rows removed in 1.4.291. Same narrow scope as before, never upstream's per-server switch.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  forgetServerRoute,
  getPairedServerAccess,
  pairedServerAsksWanted,
  serverRouteEnvironments
} from '../runtime/orchestration/db/federation/paired-server-asks-store'
import { peerMailRelayEnvironments } from '../runtime/orchestration/federation/peer-mail/peer-mail-relay-environments'
import { OPEN_CHAT_METHODS } from '../runtime/rpc/methods/agent-conversations/open-chat-list-method'
import { CHAT_SEND_LIMIT_METHODS } from '../runtime/rpc/methods/agent-conversations/chat-send-limit-method'
import {
  SERVER_CHAT_MAIL_LIST_METHOD,
  SERVER_CHAT_MAIL_SET_METHOD
} from '../../shared/chat-routing/server-chat-mail-contract'
import { HUB_RELAY_COMPUTERS_METHOD } from '../../shared/chat-routing/chat-send-limit-contract'
import {
  HUB_RELAY_CARDS_METHOD,
  HUB_RELAY_DECIDE_METHOD
} from '../../shared/chat-routing/hub-relay-card-contract'
import {
  HUB_RELAY_HIDDEN,
  SERVER_CHAT_MAIL_HIDDEN
} from '../../shared/chat-routing/overhedge-hidden-features'
import { isClientChatServerAllowed, setClientChatServerAllowed } from './client-chat-grant'
import { overhedgeGrants } from './overhedge-grants'

const A = { serverKey: 'key_a', environmentId: 'env_a' }

describe('the Overhedge grant table', () => {
  let dir: string
  let path: string
  let db: OrchestrationDb

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'overhedge-grants-'))
    path = join(dir, 'orchestration.db')
    db = new OrchestrationDb(path)
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const count = (table: string) =>
    Number(db.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n)

  it('is the default store, and both features are registered', () => {
    expect(overhedgeGrants().hidden).toBe(false)
    expect(SERVER_CHAT_MAIL_HIDDEN).toBe(false)
    expect(HUB_RELAY_HIDDEN).toBe(false)
    const names = [...OPEN_CHAT_METHODS, ...CHAT_SEND_LIMIT_METHODS].map((method) => method.name)
    for (const name of [
      SERVER_CHAT_MAIL_LIST_METHOD,
      SERVER_CHAT_MAIL_SET_METHOD,
      HUB_RELAY_COMPUTERS_METHOD,
      HUB_RELAY_CARDS_METHOD,
      HUB_RELAY_DECIDE_METHOD
    ]) {
      expect(names).toContain(name)
    }
  })

  it('keeps each grant to its own scope and never writes an upstream switch', () => {
    setClientChatServerAllowed(db, A, true)
    overhedgeGrants().set(db, { ...A, grantId: 'hub-relay:env_b', allowed: true })
    expect(isClientChatServerAllowed(db, 'key_a')).toBe(true)
    expect(overhedgeGrants().isAllowed(db, 'key_a', 'hub-relay:env_b')).toBe(true)
    // The relay to B is not a relay to C, and another server has nothing.
    expect(overhedgeGrants().isAllowed(db, 'key_a', 'hub-relay:env_c')).toBe(false)
    expect(isClientChatServerAllowed(db, 'key_other')).toBe(false)
    // Nothing reaches upstream's tables: A's agents still can't message bots here.
    expect(getPairedServerAccess(db, 'key_a')).toBeNull()
    expect(count('paired_server_allowances')).toBe(0)
    expect(count('paired_server_asks')).toBe(0)
    expect(overhedgeGrants().list(db, 'overhedge:chats')).toEqual([
      { ...A, grantId: 'overhedge:chats', allowed: true }
    ])
    expect(() => overhedgeGrants().isAllowed(db, 'key_a', 'bot:docs')).toThrow(/not an Overhedge/)
  })

  it('turned off, the row stays (allowed false) and the change survives a restart', () => {
    setClientChatServerAllowed(db, A, true)
    setClientChatServerAllowed(db, A, false)
    db.close()
    db = new OrchestrationDb(path)
    expect(isClientChatServerAllowed(db, 'key_a')).toBe(false)
    expect(overhedgeGrants().list(db, 'overhedge:chats')).toEqual([
      { ...A, grantId: 'overhedge:chats', allowed: false }
    ])
  })

  it("keeps its server's pull loop running, on or off, as the old allowance rows did", () => {
    expect(pairedServerAsksWanted(db, 'env_a')).toBe(false)
    expect(peerMailRelayEnvironments(db).has('env_a')).toBe(false)
    setClientChatServerAllowed(db, A, true)
    expect(pairedServerAsksWanted(db, 'env_a')).toBe(true)
    expect(peerMailRelayEnvironments(db).has('env_a')).toBe(true)
    setClientChatServerAllowed(db, A, false)
    expect(pairedServerAsksWanted(db, 'env_a')).toBe(true)
    expect(pairedServerAsksWanted(db, 'env_b')).toBe(false)
  })

  it('goes with its pairing, as upstream routes its own rows', () => {
    setClientChatServerAllowed(db, A, true)
    overhedgeGrants().set(db, { ...A, grantId: 'hub-relay:env_b', allowed: true })
    setClientChatServerAllowed(db, { serverKey: 'key_c', environmentId: 'env_c' }, true)
    expect(serverRouteEnvironments(db, 'key_a')).toEqual(['env_a'])
    forgetServerRoute(db, 'env_a')
    expect(isClientChatServerAllowed(db, 'key_a')).toBe(false)
    expect(overhedgeGrants().isAllowed(db, 'key_a', 'hub-relay:env_b')).toBe(false)
    expect(isClientChatServerAllowed(db, 'key_c')).toBe(true)
    expect(pairedServerAsksWanted(db, 'env_a')).toBe(false)
  })
})
