import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { closeAllPools } from "./utils/undici-clients";
import { closePublishQueue } from "./queue/publish.queue";
import { closeDb } from "./db/sqlite";

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      env: env.NODE_ENV,
      pid: process.pid,
      sharpConcurrency: env.SHARP_CONCURRENCY,
      platformConcurrency: env.PLATFORM_CONCURRENCY,
      uploadConcurrency: env.UPLOAD_CONCURRENCY,
      redisEnabled: Boolean(env.REDIS_URL),
      metricsEnabled: env.METRICS_ENABLED,
      sentryEnabled: Boolean(env.SENTRY_DSN),
      asyncDefault: env.ASYNC_PUBLISH_DEFAULT,
    },
    "Intelligent Asset Processing Engine listening",
  );
});

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  logger.info({ signal }, "Shutdown signal received");
  server.close(async (err) => {
    if (err) logger.error({ err: err.message }, "Error during server close");
    await closePublishQueue();
    await closeAllPools();
    closeDb();
    process.exit(err ? 1 : 0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("unhandledRejection", (reason) => {
  logger.error(
    { reason: reason instanceof Error ? reason.message : String(reason) },
    "Unhandled promise rejection",
  );
});
process.on("uncaughtException", (err) => {
  logger.error({ err: err.message }, "Uncaught exception");
  process.exit(1);
});
