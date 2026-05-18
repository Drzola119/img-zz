import pino from "pino";
import { env } from "../config/env";

/**
 * Structured JSON logger. Pretty output is only enabled in development.
 * Bunny credentials and raw image payloads must never be logged.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "intelligent-asset-processing-engine" },
  redact: {
    paths: [
      "req.headers.authorization",
      "headers.authorization",
      "AccessKey",
      "accessKey",
      "imageBase64",
      "*.imageBase64",
    ],
    censor: "[REDACTED]",
  },
  transport:
    env.NODE_ENV === "development"
      ? {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "SYS:standard" },
        }
      : undefined,
});
