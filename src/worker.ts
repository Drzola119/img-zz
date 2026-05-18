/**
 * Standalone BullMQ worker. Run via:
 *   pnpm worker         (development)
 *   pnpm build && node dist/worker.js   (production)
 *   pm2 start ecosystem.config.cjs --only iape-worker
 *
 * Pulls publish jobs from Redis, runs the asset pipeline + upload-post.com
 * call, persists the result on the job for /jobs/:id polling.
 */
import { Worker } from "bullmq";
import { env } from "./config/env";
import { configureSharp } from "./config/sharp";
import { initSentry } from "./config/sentry";
import { getRedis } from "./config/redis";
import { PUBLISH_QUEUE_NAME, type PublishJobData } from "./queue/publish.queue";
import { runAssetPipelineWithMeta } from "./services/asset-pipeline.service";
import { publishViaUploadPost } from "./services/uploadpost.service";
import { logger } from "./utils/logger";
import { closeAllPools } from "./utils/undici-clients";
import type { PublishRequest } from "./schemas/publish.schema";

initSentry();
configureSharp();

const connection = getRedis();
if (!connection) {
  logger.error("Worker requires REDIS_URL to be set.");
  process.exit(1);
}

const worker = new Worker<PublishJobData>(
  PUBLISH_QUEUE_NAME,
  async (job) => {
    const { request } = job.data as { request: PublishRequest };
    await job.updateProgress({ stage: "processing", percent: 10 });

    const { response: pipeline } = await runAssetPipelineWithMeta(request);
    await job.updateProgress({ stage: "publishing", percent: 70 });

    const publish = await publishViaUploadPost(pipeline, request.publish);
    await job.updateProgress({ stage: "done", percent: 100 });

    return {
      success: pipeline.success && publish.success,
      pipeline,
      publish,
    };
  },
  {
    connection,
    concurrency: env.WORKER_CONCURRENCY,
  },
);

worker.on("ready", () =>
  logger.info(
    { queue: PUBLISH_QUEUE_NAME, concurrency: env.WORKER_CONCURRENCY },
    "Worker ready",
  ),
);
worker.on("failed", (job, err) =>
  logger.warn(
    { id: job?.id, attempts: job?.attemptsMade, err: err.message },
    "Job failed",
  ),
);
worker.on("completed", (job) =>
  logger.info({ id: job.id, ms: Date.now() - job.timestamp }, "Job completed"),
);

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  logger.info({ signal }, "Worker shutdown");
  await worker.close();
  await closeAllPools();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
