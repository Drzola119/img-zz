import { Router } from "express";
import {
  listPlatformsController,
  processAssetsController,
} from "../controllers/asset.controller";
import { asyncHandler } from "../utils/async-handler";
import { validateBody } from "../middleware/validate-request";
import { processAssetsRequestSchema } from "../schemas/asset.schema";

export const assetRouter: Router = Router();

assetRouter.get("/platforms", listPlatformsController);

assetRouter.post(
  "/process-assets",
  validateBody(processAssetsRequestSchema),
  asyncHandler(processAssetsController),
);
