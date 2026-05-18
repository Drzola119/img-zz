import path from "node:path";
import fs from "node:fs";
import Database, { type Database as SqliteDB } from "better-sqlite3";
import { env } from "../config/env";
import { logger } from "../utils/logger";

let db: SqliteDB | null = null;

/**
 * Returns a singleton SQLite handle. Auto-creates the parent directory and
 * runs idempotent migrations on first use. WAL journal mode is enabled for
 * concurrent readers (Express handlers) without lock contention.
 */
export function getDb(): SqliteDB {
  if (db) return db;
  const abs = path.resolve(env.API_KEYS_DB_PATH);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  db = new Database(abs);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  logger.info({ path: abs }, "SQLite ready");
  return db;
}

function migrate(d: SqliteDB): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hashed_key TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      label TEXT,
      scopes TEXT NOT NULL DEFAULT 'process,publish',
      rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
      monthly_quota INTEGER NOT NULL DEFAULT 0,
      monthly_used INTEGER NOT NULL DEFAULT 0,
      monthly_period TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_used_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_api_keys_client ON api_keys(client_id);
  `);
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
