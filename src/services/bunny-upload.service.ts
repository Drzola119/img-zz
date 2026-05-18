import { env } from "../config/env";
import type { PlatformKey } from "../types/asset.types";
import { BunnyUploadError } from "../utils/errors";
import { getPool } from "../utils/undici-clients";
import { logger } from "../utils/logger";
import { bunnyUploadDuration } from "../utils/metrics";

function buildStorageHost(): string {
  const region = env.BUNNY_STORAGE_REGION.trim().toLowerCase();
  return region.length === 0
    ? "https://storage.bunnycdn.com"
    : `https://${region}.storage.bunnycdn.com`;
}

const STORAGE_HOST = buildStorageHost();

export interface BunnyUploadInput {
  clientId: string;
  jobId: string;
  platform: PlatformKey;
  buffer: Buffer;
  contentHash?: string;
  /** File extension override. Defaults to "jpg". */
  extension?: "jpg" | "webp" | "avif" | "png";
  /** Content-Type header. Defaults to "image/jpeg". */
  contentType?: string;
}

export interface BunnyUploadResult {
  cdnUrl: string;
  storagePath: string;
}

const MAX_RETRIES = 2;

function buildStoragePath(input: BunnyUploadInput): string {
  const ext = input.extension ?? "jpg";
  const fileName = input.contentHash
    ? `${input.platform}_${input.contentHash}.${ext}`
    : `${input.platform}_asset.${ext}`;
  return `${encodeURIComponent(input.clientId)}/${encodeURIComponent(input.jobId)}/${fileName}`;
}

/**
 * Uploads a processed asset directly from memory to Bunny Edge Storage using
 * a long-lived undici Pool (HTTP keep-alive). Retries transient failures with
 * bounded backoff. Records latency in Prometheus.
 */
export async function uploadAssetToBunny(
  input: BunnyUploadInput,
): Promise<BunnyUploadResult> {
  const storagePath = buildStoragePath(input);
  const uploadPath = `/${env.BUNNY_STORAGE_ZONE_NAME}/${storagePath}`;
  const cdnUrl = `${env.BUNNY_PULL_ZONE_URL}/${storagePath}`;

  const pool = getPool(STORAGE_HOST);
  const contentType = input.contentType ?? "image/jpeg";
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const start = process.hrtime.bigint();
    try {
      const res = await pool.request({
        method: "PUT",
        path: uploadPath,
        headers: {
          AccessKey: env.BUNNY_STORAGE_ACCESS_KEY,
          "Content-Type": contentType,
          "Content-Length": String(input.buffer.length),
          "Cache-Control": "public, max-age=31536000, immutable",
          accept: "application/json",
        },
        body: input.buffer,
        bodyTimeout: env.HTTP_TIMEOUT_MS,
        headersTimeout: env.HTTP_TIMEOUT_MS,
      });
      // Drain body to release the connection back to the pool.
      await res.body.dump();
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      bunnyUploadDuration.labels(input.platform, "ok").observe(seconds);
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error(`HTTP ${res.statusCode}`);
      }
      return { cdnUrl, storagePath };
    } catch (err) {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      bunnyUploadDuration.labels(input.platform, "err").observe(seconds);
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const status = /HTTP (\d+)/.exec(msg)?.[1];
      const retriable =
        !status ||
        status === "408" ||
        status === "429" ||
        (Number(status) >= 500 && Number(status) < 600);
      logger.warn(
        {
          platform: input.platform,
          clientId: input.clientId,
          jobId: input.jobId,
          attempt,
          status: status ?? null,
          retriable,
        },
        "Bunny upload attempt failed",
      );
      if (!retriable || attempt === MAX_RETRIES) break;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }

  throw new BunnyUploadError("Failed to upload processed asset to Bunny Storage.", {
    platform: input.platform,
    error: lastError instanceof Error ? lastError.message : String(lastError),
  });
}

/**
 * Verifies all required Bunny env vars are present.
 */
export function assertBunnyConfigured(): void {
  if (!env.BUNNY_STORAGE_ZONE_NAME || !env.BUNNY_STORAGE_ACCESS_KEY || !env.BUNNY_PULL_ZONE_URL) {
    throw new Error("ENV_VALIDATION_FAILED: Bunny Storage configuration is incomplete.");
  }
}
