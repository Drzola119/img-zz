import type { Request, Response } from "express";
import { getPublishQueue } from "../queue/publish.queue";
import { AppError } from "../utils/errors";
import { ERROR_CODES } from "../constants/error-codes";

/**
 * GET /api/v1/jobs/:id — returns the latest BullMQ job state. Returns 503
 * if Redis isn't configured (synchronous-only deployment).
 */
export async function getJobController(
  req: Request,
  res: Response,
): Promise<void> {
  const queue = getPublishQueue();
  if (!queue) {
    throw new AppError(
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      "Async jobs are not enabled (REDIS_URL is not set).",
      503,
    );
  }
  const job = await queue.getJob(req.params.id);
  if (!job) {
    res.status(404).json({
      success: false,
      error: { code: ERROR_CODES.VALIDATION_ERROR, message: "Job not found." },
    });
    return;
  }
  // Authorization: API keys can only read their own client's jobs.
  if (req.apiKey && job.data?.clientId && job.data.clientId !== req.apiKey.clientId) {
    res.status(403).json({
      success: false,
      error: { code: ERROR_CODES.UNAUTHORIZED, message: "Forbidden." },
    });
    return;
  }
  const state = await job.getState();
  res.status(200).json({
    success: true,
    job: {
      id: job.id,
      state,
      progress: job.progress,
      attemptsMade: job.attemptsMade,
      returnvalue: job.returnvalue,
      failedReason: job.failedReason,
      finishedOn: job.finishedOn,
      processedOn: job.processedOn,
      timestamp: job.timestamp,
    },
  });
}
