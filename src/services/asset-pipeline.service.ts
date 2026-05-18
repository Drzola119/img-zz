import pLimit from "p-limit";
import { env } from "../config/env";
import { getPlatformSpec } from "../config/platforms";
import { ERROR_CODES } from "../constants/error-codes";
import type { ProcessAssetsRequest } from "../schemas/asset.schema";
import type {
  AlternateEncoding,
  PlatformFailureResult,
  PlatformKey,
  PlatformSuccessResult,
  ProcessAssetsResponse,
  ProcessingOptions,
} from "../types/asset.types";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";
import { decodeBase64Image } from "../utils/buffer";
import { shortHash } from "../utils/hash";
import { imageProcessDuration } from "../utils/metrics";
import { fetchImageFromUrl } from "./image-fetch.service";
import {
  prepareSource,
  processForPlatform,
  reencodeAlternate,
  type PreparedSource,
} from "./image-process.service";
import { uploadAssetToBunny } from "./bunny-upload.service";
import { cacheGetJson, cacheSetJson } from "./cache.service";

async function resolveSource(req: ProcessAssetsRequest): Promise<{
  rawBuffer: Buffer;
  rawHash: string;
}> {
  if (req.imageUrl) {
    const fetched = await fetchImageFromUrl(req.imageUrl);
    return { rawBuffer: fetched.buffer, rawHash: shortHash(fetched.buffer) };
  }
  if (req.imageBase64) {
    const decoded = decodeBase64Image(req.imageBase64, env.MAX_INPUT_BYTES);
    return { rawBuffer: decoded.buffer, rawHash: shortHash(decoded.buffer) };
  }
  throw new AppError(
    ERROR_CODES.INVALID_IMAGE_SOURCE,
    "No image source provided.",
    400,
  );
}

interface PlatformOutcome {
  platform: PlatformKey;
  result: PlatformSuccessResult | PlatformFailureResult;
}

function platformCacheKey(
  rawHash: string,
  platform: PlatformKey,
  opts: ProcessingOptions,
): string {
  return `iape:asset:${rawHash}:${platform}:${opts.mode}:${opts.jpegQuality}:${opts.enableBlurFillFallback ? 1 : 0}`;
}

async function maybeAlternates(
  prepared: PreparedSource,
  jpegBuffer: Buffer,
  rawHash: string,
  platform: PlatformKey,
  ctx: { clientId: string; jobId: string },
  uploadLimit: ReturnType<typeof pLimit>,
): Promise<AlternateEncoding[]> {
  if (!env.ENABLE_AVIF && !env.ENABLE_WEBP) return [];
  void prepared;
  const out: AlternateEncoding[] = [];
  const variants: ("webp" | "avif")[] = [];
  if (env.ENABLE_WEBP) variants.push("webp");
  if (env.ENABLE_AVIF) variants.push("avif");

  await Promise.all(
    variants.map(async (fmt) => {
      try {
        const buf = await reencodeAlternate(jpegBuffer, fmt);
        const variantHash = shortHash(rawHash, platform, fmt, buf.length);
        const upload = await uploadLimit(() =>
          uploadAssetToBunny({
            clientId: ctx.clientId,
            jobId: ctx.jobId,
            platform,
            buffer: buf,
            contentHash: variantHash,
            extension: fmt,
            contentType: fmt === "webp" ? "image/webp" : "image/avif",
          }),
        );
        out.push({ format: fmt, cdnUrl: upload.cdnUrl, bytes: buf.length });
      } catch (err) {
        logger.warn(
          {
            platform,
            fmt,
            err: err instanceof Error ? err.message : String(err),
          },
          "Alternate encoding upload failed (non-fatal)",
        );
      }
    }),
  );
  return out;
}

async function runPlatform(
  prepared: PreparedSource,
  rawHash: string,
  platform: PlatformKey,
  options: ProcessingOptions,
  ctx: { clientId: string; jobId: string },
  uploadLimit: ReturnType<typeof pLimit>,
): Promise<PlatformOutcome> {
  const start = Date.now();
  const spec = getPlatformSpec(platform);

  // Hot-path cache: identical (content, platform, options) => same result.
  const cacheKey = platformCacheKey(rawHash, platform, options);
  const cached = await cacheGetJson<PlatformSuccessResult>(cacheKey, "platform");
  if (cached) {
    return {
      platform,
      result: { ...cached, cached: true },
    };
  }

  try {
    const procStart = process.hrtime.bigint();
    const processed = await processForPlatform(prepared, spec, options);
    imageProcessDuration
      .labels(platform, processed.modeApplied)
      .observe(Number(process.hrtime.bigint() - procStart) / 1e9);

    const variantHash = shortHash(
      rawHash,
      platform,
      processed.modeApplied,
      processed.width,
      processed.height,
      options.jpegQuality,
    );

    const upload = await uploadLimit(() =>
      uploadAssetToBunny({
        clientId: ctx.clientId,
        jobId: ctx.jobId,
        platform,
        buffer: processed.buffer,
        contentHash: variantHash,
      }),
    );

    const alternates = await maybeAlternates(
      prepared,
      processed.buffer,
      rawHash,
      platform,
      ctx,
      uploadLimit,
    );

    const result: PlatformSuccessResult = {
      success: true,
      cdnUrl: upload.cdnUrl,
      alternates: alternates.length ? alternates : undefined,
      target: { width: spec.width, height: spec.height },
      output: { width: processed.width, height: processed.height, format: processed.format },
      modeRequested: options.mode,
      modeApplied: processed.modeApplied,
      blurFillUsed: processed.blurFillUsed,
      upscalePrevented: processed.upscalePrevented,
      warnings: processed.warnings,
    };

    // Best-effort cache (no await -> don't block response).
    void cacheSetJson(cacheKey, result);

    logger.info(
      {
        clientId: ctx.clientId,
        jobId: ctx.jobId,
        platform,
        modeApplied: processed.modeApplied,
        durationMs: Date.now() - start,
        bytes: processed.buffer.length,
      },
      "Platform asset processed",
    );

    return { platform, result };
  } catch (err) {
    const code = err instanceof AppError ? err.code : ERROR_CODES.IMAGE_PROCESSING_FAILED;
    const message = err instanceof AppError ? err.message : "Failed to process platform asset.";
    logger.warn(
      {
        clientId: ctx.clientId,
        jobId: ctx.jobId,
        platform,
        code,
        message,
        durationMs: Date.now() - start,
      },
      "Platform processing failed",
    );
    return {
      platform,
      result: { success: false, error: { code, message } },
    };
  }
}

async function runFanOut(
  req: ProcessAssetsRequest,
): Promise<{ response: ProcessAssetsResponse; rawHash: string }> {
  const overallStart = Date.now();
  const { rawBuffer, rawHash } = await resolveSource(req);
  const prepared = await prepareSource(rawBuffer);

  const platforms = req.platforms;
  const platformLimit = pLimit(env.PLATFORM_CONCURRENCY);
  const uploadLimit = pLimit(env.UPLOAD_CONCURRENCY);

  const outcomes = await Promise.all(
    platforms.map((p) =>
      platformLimit(() =>
        runPlatform(
          prepared,
          rawHash,
          p,
          req.processingOptions,
          { clientId: req.clientId, jobId: req.jobId },
          uploadLimit,
        ),
      ),
    ),
  );

  const results: Partial<Record<PlatformKey, PlatformSuccessResult>> = {};
  const failures: Partial<Record<PlatformKey, PlatformFailureResult>> = {};
  for (const out of outcomes) {
    if (out.result.success) results[out.platform] = out.result;
    else failures[out.platform] = out.result;
  }

  const succeeded = Object.keys(results).length;
  const failed = Object.keys(failures).length;

  const response: ProcessAssetsResponse = {
    success: failed === 0,
    clientId: req.clientId,
    jobId: req.jobId,
    source: {
      width: prepared.originalMeta.width,
      height: prepared.originalMeta.height,
      format: prepared.originalMeta.format,
    },
    summary: { requested: platforms.length, succeeded, failed },
    results,
    failures,
  };

  logger.info(
    {
      clientId: req.clientId,
      jobId: req.jobId,
      requested: platforms.length,
      succeeded,
      failed,
      durationMs: Date.now() - overallStart,
    },
    "Asset pipeline completed",
  );

  return { response, rawHash };
}

export async function runAssetPipeline(
  req: ProcessAssetsRequest,
): Promise<ProcessAssetsResponse> {
  return (await runFanOut(req)).response;
}

export async function runAssetPipelineWithMeta(
  req: ProcessAssetsRequest,
): Promise<{ response: ProcessAssetsResponse; rawHash: string }> {
  return runFanOut(req);
}
