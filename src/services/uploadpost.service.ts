import { env } from "../config/env";
import { PLATFORM_TO_UPLOADPOST, type UploadPostPhotoPlatform } from "../config/uploadpost";
import { ERROR_CODES } from "../constants/error-codes";
import type { PlatformKey, ProcessAssetsResponse } from "../types/asset.types";
import { AppError, UploadPostError } from "../utils/errors";
import { getPool } from "../utils/undici-clients";
import { logger } from "../utils/logger";
import { uploadpostDuration } from "../utils/metrics";

export interface PublishRequest {
  user: string;
  title?: string;
  caption?: string;
  description?: string;
  facebookPageId?: string;
  pinterestBoardId?: string;
  subreddit?: string;
  flairId?: string;
  asyncUpload?: boolean;
  scheduledDate?: string;
  timezone?: string;
}

export interface PublishOutcome {
  success: boolean;
  publishedPlatforms: UploadPostPhotoPlatform[];
  skippedPlatforms: { platform: PlatformKey; reason: string }[];
  upstream: unknown;
  requestId?: string;
}

/**
 * Calls upload-post.com's POST /api/upload_photos exactly ONCE for every
 * supported platform. Each platform receives its perfectly-sized Bunny CDN
 * URL — no re-upload, no per-platform calls.
 *
 * Powered by undici Pool (keep-alive) + Prometheus latency tracking.
 */
export async function publishViaUploadPost(
  pipelineResult: ProcessAssetsResponse,
  publishReq: PublishRequest,
): Promise<PublishOutcome> {
  if (!env.UPLOADPOST_API_KEY) {
    throw new AppError(
      ERROR_CODES.UPLOADPOST_NOT_CONFIGURED,
      "UPLOADPOST_API_KEY is not configured on the server.",
      503,
    );
  }

  const supportedPlatforms: UploadPostPhotoPlatform[] = [];
  const skipped: { platform: PlatformKey; reason: string }[] = [];
  const photosByPlatform: Partial<Record<UploadPostPhotoPlatform, string[]>> = {};

  for (const [internalKey, success] of Object.entries(pipelineResult.results) as [
    PlatformKey,
    NonNullable<ProcessAssetsResponse["results"][PlatformKey]>,
  ][]) {
    const target = PLATFORM_TO_UPLOADPOST[internalKey];
    if (!target) {
      skipped.push({
        platform: internalKey,
        reason: "Platform is not supported by upload-post.com photo endpoint.",
      });
      continue;
    }
    if (!supportedPlatforms.includes(target)) supportedPlatforms.push(target);
    (photosByPlatform[target] ??= []).push(success.cdnUrl);
  }

  for (const [internalKey, failure] of Object.entries(pipelineResult.failures) as [
    PlatformKey,
    NonNullable<ProcessAssetsResponse["failures"][PlatformKey]>,
  ][]) {
    skipped.push({
      platform: internalKey,
      reason: `Resize failed: ${failure.error.message}`,
    });
  }

  if (supportedPlatforms.length === 0) {
    throw new AppError(
      ERROR_CODES.PLATFORM_UNSUPPORTED_BY_PUBLISHER,
      "No requested platforms are publishable via upload-post.com.",
      400,
      { skipped },
    );
  }

  const body: Record<string, unknown> = {
    user: publishReq.user,
    title: publishReq.title ?? publishReq.caption ?? "",
    "platform[]": supportedPlatforms,
  };
  if (publishReq.caption) body.caption = publishReq.caption;
  if (publishReq.description) body.description = publishReq.description;
  if (publishReq.asyncUpload) body.async_upload = true;
  if (publishReq.scheduledDate) body.scheduled_date = publishReq.scheduledDate;
  if (publishReq.timezone) body.timezone = publishReq.timezone;
  if (publishReq.facebookPageId) body.facebook_page_id = publishReq.facebookPageId;
  if (publishReq.pinterestBoardId) body.pinterest_board_id = publishReq.pinterestBoardId;
  if (publishReq.subreddit) body.subreddit = publishReq.subreddit;
  if (publishReq.flairId) body.flair_id = publishReq.flairId;

  for (const [target, urls] of Object.entries(photosByPlatform) as [
    UploadPostPhotoPlatform,
    string[],
  ][]) {
    body[`${target}_photos[]`] = urls;
  }
  body["photos[]"] = Array.from(new Set(Object.values(photosByPlatform).flat()));

  const url = new URL(`${env.UPLOADPOST_API_BASE}/api/upload_photos`);
  const pool = getPool(`${url.protocol}//${url.host}`);
  const start = process.hrtime.bigint();

  try {
    const res = await pool.request({
      method: "POST",
      path: `${url.pathname}${url.search}`,
      headers: {
        Authorization: `Apikey ${env.UPLOADPOST_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      bodyTimeout: env.UPLOADPOST_TIMEOUT_MS,
      headersTimeout: env.UPLOADPOST_TIMEOUT_MS,
    });
    const text = await res.body.text();
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;

    if (res.statusCode < 200 || res.statusCode >= 300) {
      uploadpostDuration.labels("err").observe(seconds);
      logger.error(
        { status: res.statusCode, body: text, platforms: supportedPlatforms },
        "upload-post.com publish failed",
      );
      throw new UploadPostError("Publishing via upload-post.com failed.", {
        status: res.statusCode,
        upstream: text.slice(0, 2_000),
        platforms: supportedPlatforms,
      });
    }

    uploadpostDuration.labels("ok").observe(seconds);
    let data: { success?: boolean; request_id?: string } & Record<string, unknown> = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    logger.info(
      {
        platforms: supportedPlatforms,
        requestId: data.request_id,
        status: res.statusCode,
      },
      "upload-post.com publish accepted",
    );
    return {
      success: data.success !== false,
      publishedPlatforms: supportedPlatforms,
      skippedPlatforms: skipped,
      upstream: data,
      requestId: typeof data.request_id === "string" ? data.request_id : undefined,
    };
  } catch (err) {
    if (err instanceof UploadPostError) throw err;
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    uploadpostDuration.labels("err").observe(seconds);
    throw new UploadPostError("Publishing via upload-post.com failed.", {
      error: err instanceof Error ? err.message : String(err),
      platforms: supportedPlatforms,
    });
  }
}
