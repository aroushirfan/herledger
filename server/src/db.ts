import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** Rules live in the schema too, so a bug in the code cannot store nonsense. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en','ur')),
  currency TEXT NOT NULL DEFAULT 'PKR',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  currency TEXT NOT NULL,
  target_minor INTEGER NOT NULL CHECK (target_minor > 0),
  deadline TEXT,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS goals_user ON goals(user_id);

-- Append only. A mistake is undone with a second entry that points at the first.
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('deposit','withdrawal')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  occurred_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  reverses_id INTEGER UNIQUE REFERENCES entries(id),
  request_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (goal_id, request_id)
) STRICT;
CREATE TRIGGER IF NOT EXISTS entries_no_update BEFORE UPDATE ON entries
  BEGIN SELECT RAISE(ABORT, 'entries are append only'); END;

CREATE TABLE IF NOT EXISTS committees (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  currency TEXT NOT NULL,
  contribution_minor INTEGER NOT NULL CHECK (contribution_minor > 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly','monthly')),
  start_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS committees_user ON committees(user_id);

-- turn = the round in which this member receives the pot, from 1.
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY,
  committee_id INTEGER NOT NULL REFERENCES committees(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_self INTEGER NOT NULL DEFAULT 0 CHECK (is_self IN (0,1)),
  turn INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS members_committee ON members(committee_id);

CREATE TABLE IF NOT EXISTS payments (
  committee_id INTEGER NOT NULL REFERENCES committees(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  paid_on TEXT NOT NULL,
  PRIMARY KEY (committee_id, round, member_id)
) STRICT;

CREATE TABLE IF NOT EXISTS payouts (
  committee_id INTEGER NOT NULL REFERENCES committees(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  paid_on TEXT NOT NULL,
  PRIMARY KEY (committee_id, round)
) STRICT;
`;

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  return db;
}

/**
 * Runs fn completely or not at all. IMMEDIATE takes the write lock before
 * reading, so two withdrawals cannot both see the same old balance.
 */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const all = <T>(db: Db, sql: string, ...args: (string | number | null)[]): T[] =>
  db.prepare(sql).all(...args) as T[];
export const one = <T>(db: Db, sql: string, ...args: (string | number | null)[]): T | undefined =>
  db.prepare(sql).get(...args) as T | undefined;
export const run = (db: Db, sql: string, ...args: (string | number | null)[]) => {
  const r = db.prepare(sql).run(...args);
  return { id: Number(r.lastInsertRowid), changes: Number(r.changes) };
};
