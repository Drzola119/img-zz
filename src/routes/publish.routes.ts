import { Router } from "express";
import { publishController } from "../controllers/publish.controller";
import { asyncHandler } from "../utils/async-handler";
import { validateBody } from "../middleware/validate-request";
import { publishRequestSchema } from "../schemas/publish.schema";

export const publishRouter: Router = Router();

publishRouter.post(
  "/publish",
  validateBody(publishRequestSchema),
  asyncHandler(publishController),
);
