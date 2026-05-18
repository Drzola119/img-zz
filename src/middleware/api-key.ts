import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { findActiveKey, tryConsumeQuota, type ApiKeyRecord } from "../db/api-key.repo";
import { UnauthorizedError, AppError } from "../utils/errors";
import { ERROR_CODES } from "../constants/error-codes";

/**
 * Authentication middleware. Two modes, in order of preference:
 *  1) SQLite-backed keys (Authorization: Bearer <key>  OR  x-api-key: <key>).
 *     Looks up the key, attaches req.client / req.apiKey, and consumes one
 *     unit of monthly quota when configured.
 *  2) Legacy single-secret env API_KEY (back-compat for early deployments).
 *
 * Health endpoints stay open. /metrics has its own auth.
 */
export function apiKeyGuard(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (req.path === "/healthz" || req.path === "/" || req.path === "/metrics") {
    return next();
  }

  const provided =
    extractBearer(req.header("authorization")) ?? req.header("x-api-key") ?? null;

  if (provided) {
    const record = findActiveKey(provided);
    if (record) {
      const scope = scopeForPath(req.path);
      if (scope && !record.scopes.includes(scope)) {
        return next(
          new UnauthorizedError(`API key missing required scope: ${scope}.`),
        );
      }
      if (record.monthlyQuota > 0 && !tryConsumeQuota(record.id)) {
        return next(
          new AppError(
            ERROR_CODES.RATE_LIMITED,
            "Monthly quota exhausted for this API key.",
            429,
            { clientId: record.clientId },
          ),
        );
      }
      req.apiKey = record;
      req.client = { id: record.clientId };
      return next();
    }
    // Fall through to legacy check.
  }

  if (env.API_KEY) {
    if (provided && provided === env.API_KEY) {
      req.client = { id: "default" };
      return next();
    }
    return next(
      new UnauthorizedError("Invalid or missing API key (Authorization or x-api-key)."),
    );
  }

  // No auth configured at all — open service (dev mode).
  req.client = { id: "anonymous" };
  next();
}

function extractBearer(h: string | undefined): string | null {
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

function scopeForPath(path: string): string | null {
  if (path.startsWith("/v1/process") || path.startsWith("/v1/process-assets"))
    return "process";
  if (path.startsWith("/v1/publish") || path.startsWith("/v1/jobs")) return "publish";
  return null;
}
