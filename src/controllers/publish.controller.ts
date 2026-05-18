import type { Request, Response } from "express";
import { env } from "../config/env";
import type { PublishRequest } from "../schemas/publish.schema";
import { runAssetPipelineWithMeta } from "../services/asset-pipeline.service";
import { publishViaUploadPost } from "../services/uploadpost.service";
import { getPublishQueue } from "../queue/publish.queue";

/**
 * POST /api/v1/publish
 *
 * Two execution modes:
 *  - SYNC (default; or when Redis is not configured): runs the full pipeline
 *    inline and returns the final result in the response body.
 *  - ASYNC (when `async: true` or ASYNC_PUBLISH_DEFAULT=true AND Redis is up):
 *    enqueues a BullMQ job, returns 202 + { jobId }. Client polls
 *    GET /api/v1/jobs/:id for status.
 */
export async function publishController(
  req: Request,
  res: Response,
): Promise<void> {
  const body = req.body as PublishRequest;
  const wantAsync = body.async ?? env.ASYNC_PUBLISH_DEFAULT;
  const queue = getPublishQueue();

  if (wantAsync && queue) {
    const job = await queue.add(
      "publish",
      {
        request: body,
        apiKeyId: req.apiKey?.id ?? -1,
        clientId: req.client?.id ?? "anonymous",
        enqueuedAt: Date.now(),
      },
      // Idempotency: jobId is per-client+job so retries don't duplicate posts.
      { jobId: `${req.client?.id ?? "anon"}:${body.jobId}` },
    );
    res.status(202).json({
      success: true,
      mode: "async",
      jobId: job.id,
      status: "queued",
      poll: `/api/v1/jobs/${job.id}`,
    });
    return;
  }

  const { response: pipeline } = await runAssetPipelineWithMeta(body);
  const publishOutcome = await publishViaUploadPost(pipeline, body.publish);

  res.status(200).json({
    success: pipeline.success && publishOutcome.success,
    mode: "sync",
    pipeline,
    publish: publishOutcome,
  });
}
