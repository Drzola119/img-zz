import type { NextFunction, Request, Response } from "express";
import { httpRequestDuration, inflightRequests } from "../utils/metrics";

/**
 * Express middleware that records request count, in-flight gauge, and
 * latency histogram per route. Uses the matched route path so we don't blow
 * up cardinality with arbitrary URLs.
 */
export function metricsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const start = process.hrtime.bigint();
  inflightRequests.inc();
  res.on("finish", () => {
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    const route =
      (req.route && (req.baseUrl + req.route.path)) ||
      (req.originalUrl.split("?")[0] ?? "unknown");
    httpRequestDuration
      .labels(req.method, route, String(res.statusCode))
      .observe(seconds);
    inflightRequests.dec();
  });
  res.on("close", () => {
    // Defensive: ensure gauge doesn't leak on aborted requests.
    if (!res.writableEnded) inflightRequests.dec();
  });
  next();
}
