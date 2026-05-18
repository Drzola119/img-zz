import { Router } from "express";
import { metricsController } from "../controllers/metrics.controller";
import { asyncHandler } from "../utils/async-handler";

export const metricsRouter: Router = Router();
metricsRouter.get("/metrics", asyncHandler(metricsController));
