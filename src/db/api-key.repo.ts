import crypto from "node:crypto";
import { getDb } from "./sqlite";

export interface ApiKeyRecord {
  id: number;
  clientId: string;
  label: string | null;
  scopes: string[];
  rateLimitPerMin: number;
  monthlyQuota: number;
  monthlyUsed: number;
  monthlyPeriod: string | null;
  revokedAt: string | null;
}

interface DbRow {
  id: number;
  hashed_key: string;
  client_id: string;
  label: string | null;
  scopes: string;
  rate_limit_per_min: number;
  monthly_quota: number;
  monthly_used: number;
  monthly_period: string | null;
  revoked_at: string | null;
}

export function hashKey(plain: string): string {
  return crypto.createHash("sha256").update(plain).digest("hex");
}

function rowToRecord(row: DbRow): ApiKeyRecord {
  return {
    id: row.id,
    clientId: row.client_id,
    label: row.label,
    scopes: row.scopes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    rateLimitPerMin: row.rate_limit_per_min,
    monthlyQuota: row.monthly_quota,
    monthlyUsed: row.monthly_used,
    monthlyPeriod: row.monthly_period,
    revokedAt: row.revoked_at,
  };
}

/** Look up an API key by its plain-text value. Returns null when not found or revoked. */
export function findActiveKey(plain: string): ApiKeyRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM api_keys WHERE hashed_key = ? AND revoked_at IS NULL")
    .get(hashKey(plain)) as DbRow | undefined;
  return row ? rowToRecord(row) : null;
}

export interface CreateKeyInput {
  clientId: string;
  label?: string;
  scopes?: string[];
  rateLimitPerMin?: number;
  monthlyQuota?: number;
}

/** Generates a new key and persists its hash. Returns the plain key (shown once). */
export function createKey(input: CreateKeyInput): { plainKey: string; record: ApiKeyRecord } {
  const plainKey = `iape_${crypto.randomBytes(24).toString("base64url")}`;
  const scopes = (input.scopes ?? ["process", "publish"]).join(",");
  const rate = input.rateLimitPerMin ?? 60;
  const quota = input.monthlyQuota ?? 0;

  const stmt = getDb().prepare(
    `INSERT INTO api_keys (hashed_key, client_id, label, scopes, rate_limit_per_min, monthly_quota)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const info = stmt.run(hashKey(plainKey), input.clientId, input.label ?? null, scopes, rate, quota);

  const row = getDb()
    .prepare("SELECT * FROM api_keys WHERE id = ?")
    .get(info.lastInsertRowid) as DbRow;
  return { plainKey, record: rowToRecord(row) };
}

export function revokeKey(plain: string): boolean {
  const res = getDb()
    .prepare("UPDATE api_keys SET revoked_at = datetime('now') WHERE hashed_key = ?")
    .run(hashKey(plain));
  return res.changes > 0;
}

export function listKeys(clientId?: string): ApiKeyRecord[] {
  const sql = clientId
    ? "SELECT * FROM api_keys WHERE client_id = ? ORDER BY id DESC"
    : "SELECT * FROM api_keys ORDER BY id DESC";
  const rows = (clientId ? getDb().prepare(sql).all(clientId) : getDb().prepare(sql).all()) as DbRow[];
  return rows.map(rowToRecord);
}

function currentPeriod(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Atomically increments monthly usage and resets the period when needed.
 * Returns false when quota would be exceeded (caller must reject the request).
 */
export function tryConsumeQuota(id: number): boolean {
  const db = getDb();
  const period = currentPeriod();
  const tx = db.transaction(() => {
    const row = db
      .prepare("SELECT monthly_quota, monthly_used, monthly_period FROM api_keys WHERE id = ?")
      .get(id) as
      | Pick<DbRow, "monthly_quota" | "monthly_used" | "monthly_period">
      | undefined;
    if (!row) return false;
    const used = row.monthly_period === period ? row.monthly_used : 0;
    if (row.monthly_quota > 0 && used >= row.monthly_quota) return false;
    db.prepare(
      `UPDATE api_keys
         SET monthly_used = ?,
             monthly_period = ?,
             last_used_at = datetime('now')
       WHERE id = ?`,
    ).run(used + 1, period, id);
    return true;
  });
  return tx() as boolean;
}
