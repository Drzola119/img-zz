import { Router } from "express";
import { getJobController } from "../controllers/jobs.controller";
import { asyncHandler } from "../utils/async-handler";

export const jobsRouter: Router = Router();
jobsRouter.get("/jobs/:id", asyncHandler(getJobController));
