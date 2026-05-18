import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import RedisStore from "rate-limit-redis";
import type { Request } from "express";
import { env } from "../config/env";
import { ERROR_CODES } from "../constants/error-codes";
import { getRedis, isRedisEnabled } from "../config/redis";

/**
 * API rate limiter. Per-API-key when authenticated (so a single client can't
 * use multiple IPs to bypass), else per-IP. Backed by Redis when configured;
 * otherwise the default in-memory store works fine for a single-VPS deploy.
 */
function keyGenerator(req: Request): string {
  if (req.apiKey) return `key:${req.apiKey.id}`;
  if (req.client?.id) return `cli:${req.client.id}`;
  // Reuse express-rate-limit's IP key generator so IPv6 is normalized correctly.
  return ipKeyGenerator(req.ip ?? "unknown");
}

function pickLimit(req: Request): number {
  return req.apiKey?.rateLimitPerMin ?? env.RATE_LIMIT_MAX;
}

const redisStore = (() => {
  if (!isRedisEnabled()) return undefined;
  const r = getRedis();
  if (!r) return undefined;
  return new RedisStore({
    sendCommand: (...args: string[]) => r.call(...args) as Promise<unknown>,
    prefix: "rl:",
  });
})();

export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: pickLimit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator,
  store: redisStore,
  skip: (req) => req.path === "/healthz" || req.path === "/" || req.path === "/metrics",
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: ERROR_CODES.RATE_LIMITED,
        message: "Rate limit exceeded. Please retry later.",
      },
    });
  },
});
