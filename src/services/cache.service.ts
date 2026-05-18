import { getRedis } from "../config/redis";
import { env } from "../config/env";
import { cacheHits, cacheMisses } from "../utils/metrics";
import { logger } from "../utils/logger";

/**
 * Tiny Redis-backed JSON cache. No-op when REDIS_URL is unset, so the rest of
 * the app stays oblivious to whether Redis is wired in.
 */

export async function cacheGetJson<T>(key: string, scope = "default"): Promise<T | null> {
  const r = getRedis();
  if (!r) return null;
  try {
    const raw = await r.get(key);
    if (raw == null) {
      cacheMisses.inc({ scope });
      return null;
    }
    cacheHits.inc({ scope });
    return JSON.parse(raw) as T;
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err), key }, "cacheGet failed");
    return null;
  }
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSeconds: number = env.CACHE_TTL_SECONDS,
): Promise<void> {
  const r = getRedis();
  if (!r) return;
  try {
    await r.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err), key }, "cacheSet failed");
  }
}
