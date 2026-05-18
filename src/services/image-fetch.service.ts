import axios, { AxiosError } from "axios";
import { env } from "../config/env";
import { ImageFetchError, RequestTooLargeError } from "../utils/errors";
import { httpAgent, httpsAgent } from "../utils/http-agents";
import { logger } from "../utils/logger";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

export interface FetchedImage {
  buffer: Buffer;
  contentType: string | null;
  byteLength: number;
}

/**
 * Downloads an image from a remote URL into memory with strict safety controls:
 * - allow-lists http(s) only
 * - enforces a configurable timeout
 * - enforces MAX_INPUT_BYTES cap (early via Content-Length, late via buffer size)
 * - validates content-type when reported by the origin
 */
export async function fetchImageFromUrl(imageUrl: string): Promise<FetchedImage> {
  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    throw new ImageFetchError("Image URL is malformed.");
  }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new ImageFetchError("Only http and https URLs are allowed.", {
      protocol: parsed.protocol,
    });
  }

  try {
    const response = await axios.get<ArrayBuffer>(parsed.toString(), {
      responseType: "arraybuffer",
      timeout: env.HTTP_TIMEOUT_MS,
      maxContentLength: env.MAX_INPUT_BYTES,
      maxBodyLength: env.MAX_INPUT_BYTES,
      validateStatus: (s) => s >= 200 && s < 300,
      headers: { Accept: "image/*" },
      httpAgent,
      httpsAgent,
      decompress: true,
    });

    const contentType =
      typeof response.headers["content-type"] === "string"
        ? response.headers["content-type"]
        : null;

    if (contentType && !contentType.toLowerCase().startsWith("image/")) {
      throw new ImageFetchError("Remote URL did not return an image.", { contentType });
    }

    const buffer = Buffer.from(response.data);
    if (buffer.length === 0) {
      throw new ImageFetchError("Remote image is empty.");
    }
    if (buffer.length > env.MAX_INPUT_BYTES) {
      throw new RequestTooLargeError("Remote image exceeds maximum allowed size.", {
        bytes: buffer.length,
        maxBytes: env.MAX_INPUT_BYTES,
      });
    }

    return { buffer, contentType, byteLength: buffer.length };
  } catch (err) {
    if (err instanceof ImageFetchError || err instanceof RequestTooLargeError) throw err;
    if (err instanceof AxiosError) {
      const status = err.response?.status;
      logger.warn(
        { url: parsed.toString(), status, code: err.code },
        "Failed to fetch source image",
      );
      throw new ImageFetchError("Failed to download source image.", {
        status: status ?? null,
        code: err.code ?? null,
      });
    }
    throw new ImageFetchError("Failed to download source image.");
  }
}
