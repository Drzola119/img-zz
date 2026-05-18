import * as Sentry from "@sentry/node";
import { env } from "./env";
import { logger } from "../utils/logger";

let initialized = false;

/**
 * Initializes Sentry when SENTRY_DSN is present. Must be called BEFORE
 * createApp() so Sentry's Express integration captures every request.
 */
export function initSentry(): void {
  if (initialized) return;
  if (!env.SENTRY_DSN) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
  });
  initialized = true;
  logger.info("Sentry initialized");
}

export { Sentry };
