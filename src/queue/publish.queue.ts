import { Queue, QueueEvents } from "bullmq";
import { getRedis, isRedisEnabled } from "../config/redis";
import { logger } from "../utils/logger";

export const PUBLISH_QUEUE_NAME = "asset-publish";

let publishQueue: Queue | null = null;
let publishEvents: QueueEvents | null = null;

export interface PublishJobData {
  request: unknown;
  apiKeyId: number;
  clientId: string;
  enqueuedAt: number;
}

/**
 * Returns the publish queue when Redis is available, else null. Callers must
 * branch: with Redis we enqueue and return jobId; without Redis we run the
 * pipeline synchronously in the request.
 */
export function getPublishQueue(): Queue | null {
  if (!isRedisEnabled()) return null;
  if (publishQueue) return publishQueue;
  const conn = getRedis();
  if (!conn) return null;
  publishQueue = new Queue(PUBLISH_QUEUE_NAME, {
    connection: conn,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 2_000 },
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
  publishEvents = new QueueEvents(PUBLISH_QUEUE_NAME, { connection: conn });
  publishEvents.on("failed", ({ jobId, failedReason }) =>
    logger.warn({ jobId, failedReason }, "Publish job failed"),
  );
  return publishQueue;
}

export async function closePublishQueue(): Promise<void> {
  if (publishEvents) await publishEvents.close().catch(() => undefined);
  if (publishQueue) await publishQueue.close().catch(() => undefined);
  publishEvents = null;
  publishQueue = null;
}
