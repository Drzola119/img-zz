import type { Request, Response } from "express";

/**
 * GET /health
 * Lightweight liveness probe.
 */
export function healthController(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    status: "ok",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
  });
}
