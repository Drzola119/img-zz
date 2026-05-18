import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  BUNNY_STORAGE_REGION: z.string().default(""),
  BUNNY_STORAGE_ZONE_NAME: z.string().min(1, "BUNNY_STORAGE_ZONE_NAME is required"),
  BUNNY_STORAGE_ACCESS_KEY: z.string().min(1, "BUNNY_STORAGE_ACCESS_KEY is required"),
  BUNNY_PULL_ZONE_URL: z
    .string()
    .url("BUNNY_PULL_ZONE_URL must be a valid URL")
    .transform((u) => u.replace(/\/+$/, "")),

  HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  MAX_INPUT_BYTES: z.coerce.number().int().positive().default(20 * 1024 * 1024),
  SHARP_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),

  PLATFORM_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(4),
  UPLOAD_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(8),
  MAX_SOURCE_DIMENSION: z.coerce.number().int().min(512).max(8192).default(4096),
  JSON_BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(30 * 1024 * 1024),

  CORS_ORIGINS: z.string().default("*"),
  // Legacy single-secret fallback. New deployments should use SQLite-backed keys.
  API_KEY: z.string().optional(),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),

  UPLOADPOST_API_BASE: z
    .string()
    .url()
    .default("https://api.upload-post.com")
    .transform((u) => u.replace(/\/+$/, "")),
  UPLOADPOST_API_KEY: z.string().optional(),
  UPLOADPOST_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),

  // SQLite-backed API key store. Path is relative to process cwd.
  API_KEYS_DB_PATH: z.string().default("./data/api-keys.db"),

  // Optional Redis. When present, enables: per-client rate limiting,
  // sha256(source+platform)->cdnUrl response cache, and BullMQ publish queue.
  REDIS_URL: z.string().url().optional(),
  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24 * 7),

  // BullMQ worker.
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  ASYNC_PUBLISH_DEFAULT: z.coerce.boolean().default(false),

  // Prometheus.
  METRICS_ENABLED: z.coerce.boolean().default(true),
  METRICS_AUTH_TOKEN: z.string().optional(),

  // Sentry.
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),

  // Optional extra encoders alongside JPEG.
  ENABLE_AVIF: z.coerce.boolean().default(false),
  ENABLE_WEBP: z.coerce.boolean().default(false),
});

export type AppEnv = z.infer<typeof envSchema>;

function loadEnv(): AppEnv {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`ENV_VALIDATION_FAILED: ${issues}`);
  }
  return parsed.data;
}

export const env: AppEnv = loadEnv();
