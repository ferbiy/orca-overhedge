// Overhedge: the external inbox's own SQLite file (owner-only), apart from upstream's databases so a
// port never migrates it. See OVERHEDGE.md, "External inbox".
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from '../../sqlite/sync-database'
import { hardenSqliteDatabaseFiles } from '../../sqlite/harden-database-files'

export type ExternalInboxDb = InstanceType<typeof Database>

export const EXTERNAL_INBOX_DB_FILE = 'overhedge-external-inbox.sqlite'
const SCHEMA_VERSION = 1

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS principals (
  principal TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS routes (
  route_id TEXT PRIMARY KEY,
  principal TEXT NOT NULL REFERENCES principals(principal),
  generation INTEGER NOT NULL,
  state TEXT NOT NULL,
  reason TEXT,
  chat_label TEXT NOT NULL,
  orca_session_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  epoch TEXT NOT NULL,
  agent TEXT NOT NULL,
  workspace TEXT,
  host_label TEXT NOT NULL,
  window_started_at INTEGER,
  next_seq INTEGER NOT NULL DEFAULT 1,
  next_batch_seq INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS records (
  record_id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  principal TEXT NOT NULL,
  source TEXT NOT NULL,
  generation INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  message_version_id TEXT NOT NULL,
  content_fp TEXT NOT NULL,
  meta_json TEXT NOT NULL,
  text TEXT,
  text_bytes INTEGER NOT NULL,
  state TEXT NOT NULL,
  reason TEXT,
  batch_id TEXT,
  accepted_at INTEGER NOT NULL,
  body_pruned_at INTEGER,
  UNIQUE (principal, source, route_id, message_version_id),
  UNIQUE (route_id, seq)
);
CREATE INDEX IF NOT EXISTS records_pending ON records (route_id, state, seq);
CREATE INDEX IF NOT EXISTS records_batch ON records (batch_id);
CREATE TABLE IF NOT EXISTS observations (
  principal TEXT NOT NULL,
  source TEXT NOT NULL,
  route_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  payload_fp TEXT NOT NULL,
  source_event_id TEXT,
  observed_at INTEGER NOT NULL,
  PRIMARY KEY (principal, source, route_id, external_id)
);
CREATE INDEX IF NOT EXISTS observations_record ON observations (record_id);
CREATE TABLE IF NOT EXISTS receipts (
  receipt_id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  principal TEXT NOT NULL,
  generation INTEGER NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS batches (
  batch_id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  batch_seq INTEGER NOT NULL,
  generation INTEGER NOT NULL,
  session_id TEXT NOT NULL,
  epoch TEXT NOT NULL,
  prompt TEXT NOT NULL,
  record_count INTEGER NOT NULL,
  state TEXT NOT NULL,
  reason TEXT,
  attempt INTEGER NOT NULL DEFAULT 0,
  operation_id TEXT,
  fence INTEGER,
  command_fp TEXT,
  next_attempt_at INTEGER,
  turn_state TEXT,
  turn_outcome TEXT,
  sealed_at INTEGER NOT NULL,
  admitted_at INTEGER,
  UNIQUE (route_id, batch_seq)
);
CREATE INDEX IF NOT EXISTS batches_route ON batches (route_id, state);
-- Team orchestrators (OVERHEDGE.md): who owns a routed chat and its project, set by the host user.
CREATE TABLE IF NOT EXISTS team_chats (
  orca_session_id TEXT PRIMARY KEY,
  chat_label TEXT NOT NULL,
  owner TEXT NOT NULL,
  project TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS records_principal ON records (principal, accepted_at);
`

/** Opens (and creates) the inbox file; owner-only on POSIX. ':memory:' for tests. */
export function openExternalInboxDb(path: string): ExternalInboxDb {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  }
  const db = new Database(path)
  hardenSqliteDatabaseFiles(path)
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = FULL')
  db.pragma('foreign_keys = ON')
  db.exec(SCHEMA)
  db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').run(
    'schema_version',
    String(SCHEMA_VERSION)
  )
  hardenSqliteDatabaseFiles(path)
  return db
}

/** Runs `work` in one IMMEDIATE transaction: all of it commits, or none of it. */
export function inTransaction<T>(db: ExternalInboxDb, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // The failed statement may already have ended the transaction.
    }
    throw error
  }
}
