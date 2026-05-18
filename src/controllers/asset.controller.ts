import type { Request, Response } from "express";
import type { ProcessAssetsRequest } from "../schemas/asset.schema";
import { runAssetPipeline } from "../services/asset-pipeline.service";
import { PLATFORM_SPECS } from "../config/platforms";

/**
 * POST /api/v1/process-assets
 * Thin controller: delegates to the pipeline service.
 */
export async function processAssetsController(
  req: Request,
  res: Response,
): Promise<void> {
  const body = req.body as ProcessAssetsRequest;
  const result = await runAssetPipeline(body);
  res.status(200).json(result);
}

/**
 * GET /api/v1/platforms
 * Returns the supported platform matrix.
 */
export function listPlatformsController(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    platforms: Object.values(PLATFORM_SPECS),
  });
}
