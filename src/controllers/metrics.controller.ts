import type { Request, Response } from "express";
import { env } from "../config/env";
import { registry } from "../utils/metrics";

/**
 * Exposes Prometheus metrics. Optionally protected by METRICS_AUTH_TOKEN so
 * scrapers must send "Authorization: Bearer <token>" — no public exposure.
 */
export async function metricsController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!env.METRICS_ENABLED) {
    res.status(404).end();
    return;
  }
  if (env.METRICS_AUTH_TOKEN) {
    const provided =
      (req.header("authorization") ?? "").replace(/^Bearer\s+/i, "").trim() ||
      req.header("x-metrics-token");
    if (provided !== env.METRICS_AUTH_TOKEN) {
      res.status(401).end();
      return;
    }
  }
  res.setHeader("Content-Type", registry.contentType);
  res.end(await registry.metrics());
}
