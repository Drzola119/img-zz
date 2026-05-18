import IORedis, { type Redis } from "ioredis";
import { env } from "./env";
import { logger } from "../utils/logger";

let client: Redis | null = null;
let connectAttempted = false;

/**
 * Lazy Redis accessor. Returns null when REDIS_URL is not set, so all callers
 * can gracefully degrade to in-process behavior on a single-VPS deployment.
 */
export function getRedis(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (client) return client;
  if (connectAttempted) return client;
  connectAttempted = true;

  try {
    client = new IORedis(env.REDIS_URL, {
      lazyConnect: false,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      // BullMQ requires this to be null on the connection it uses; we share it
      // for cache/rate-limit too.
      // @ts-expect-error - ioredis types accept null at runtime per BullMQ docs.
      maxRetriesPerRequest: null,
    });
    client.on("error", (err) => logger.warn({ err: err.message }, "Redis error"));
    client.on("connect", () => logger.info("Redis connected"));
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      "Redis init failed; running without Redis features",
    );
    client = null;
  }
  return client;
}

export function isRedisEnabled(): boolean {
  return Boolean(env.REDIS_URL);
}
