import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { listPairedServerAccess } from '../runtime/orchestration/db/federation/paired-server-asks-store'
import { CLIENT_CHAT_GRANT_ID } from './client-chat-grant'
import { HUB_RELAY_GRANT_PREFIX } from './hub-relay-shared'
import {
  notOverhedgeGrant,
  OVERHEDGE_CHAT_GRANT_ID_SQL,
  OVERHEDGE_HUB_RELAY_PREFIX_SQL
} from './overhedge-reserved-grant-sql'

// Upstream 1.4.291's one-time migration (paired-server-access-migration.ts) on a database an
// older Overhedge build left with its reserved grant ids in the per-bot allowance table.
describe("upstream's allowance migration never widens an Overhedge grant", () => {
  let dir: string
  let path: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'overhedge-reserved-grants-'))
    path = join(dir, 'orchestration.db')
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  /** Seeds rows as an older build left them, then reopens so the migration runs. */
  function migrate(seed: string): OrchestrationDb {
    const before = new OrchestrationDb(path)
    before.db.exec(seed)
    before.db.exec(`
      DROP TABLE paired_server_access;
      DROP TABLE paired_server_access_migration;
    `)
    before.db.pragma('user_version = 52')
    before.close()
    return new OrchestrationDb(path)
  }

  const askStates = (db: OrchestrationDb) =>
    db.db.prepare('SELECT message_id, state FROM paired_server_asks ORDER BY message_id').all()

  it('matches the ids the features use', () => {
    expect(OVERHEDGE_CHAT_GRANT_ID_SQL).toBe(CLIENT_CHAT_GRANT_ID)
    expect(OVERHEDGE_HUB_RELAY_PREFIX_SQL).toBe(HUB_RELAY_GRANT_PREFIX)
    expect(notOverhedgeGrant('a')).toBe(
      " AND a.bot_id <> 'overhedge:chats' AND a.bot_id NOT LIKE 'hub-relay:%'"
    )
  })

  it('turns no chat mail or hub relay grant into a server switch and admits none of their cards', () => {
    const db = migrate(`
      INSERT INTO paired_server_allowances (server_key, bot_id, environment_id, always, created_at)
        VALUES ('S_chats', 'overhedge:chats', 'env_chats', 1, '2026-01-01 00:00:00'),
               ('S_relay', 'hub-relay:env_b', 'env_relay', 1, '2026-01-01 00:00:00');
      INSERT INTO paired_server_asks
          (message_id, conversation_id, server_key, environment_id, root_session, bot_id, payload, state)
        VALUES ('m_chats', 'c1', 'S_chats', 'env_chats', 'r', 'b', '{}', 'card'),
               ('m_relay', 'c2', 'S_relay', 'env_relay', 'r', 'hub-relay:env_b', '{}', 'card');
    `)
    try {
      expect(listPairedServerAccess(db)).toEqual([])
      expect(askStates(db)).toEqual([
        { message_id: 'm_chats', state: 'card' },
        { message_id: 'm_relay', state: 'card' }
      ])
      expect(
        db.db.prepare('SELECT id FROM paired_server_access_migration WHERE id = 1').get()
      ).toEqual({ id: 1 })
    } finally {
      db.close()
    }
  })

  it('still carries a real bot grant over, from its own row, without admitting a held relay', () => {
    const db = migrate(`
      INSERT INTO paired_server_allowances (server_key, bot_id, environment_id, always, created_at)
        VALUES ('S_both', 'a', 'env_bot', 1, '2026-01-01 00:00:00'),
               ('S_both', 'hub-relay:env_b', 'env_relay_newer', 1, '2026-03-01 00:00:00'),
               ('S_both', 'overhedge:chats', 'env_chats_newer', 1, '2026-03-02 00:00:00');
      INSERT INTO paired_server_asks
          (message_id, conversation_id, server_key, environment_id, root_session, bot_id, payload, state)
        VALUES ('m_bot', 'c1', 'S_both', 'env_bot', 'r', 'b', '{}', 'card'),
               ('m_relay', 'c2', 'S_both', 'env_bot', 'r', 'hub-relay:env_b', '{}', 'card');
    `)
    try {
      expect(listPairedServerAccess(db)).toEqual([
        { serverKey: 'S_both', environmentId: 'env_bot', state: 'allowed' }
      ])
      expect(askStates(db)).toEqual([
        { message_id: 'm_bot', state: 'admit' },
        { message_id: 'm_relay', state: 'card' }
      ])
    } finally {
      db.close()
    }
  })
})
