import { InvalidImageSourceError, RequestTooLargeError } from "./errors";

const DATA_URI_PATTERN = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/;

export interface DecodedBase64Image {
  buffer: Buffer;
  mimeType: string | null;
}

/**
 * Decodes an image from either a data URI (data:image/...;base64,...) or a
 * raw base64 string. Throws on invalid input or oversized payloads.
 */
export function decodeBase64Image(input: string, maxBytes: number): DecodedBase64Image {
  const trimmed = input.trim();
  let mimeType: string | null = null;
  let raw = trimmed;

  const match = DATA_URI_PATTERN.exec(trimmed);
  if (match) {
    mimeType = match[1] ?? null;
    raw = match[2] ?? "";
  }

  if (raw.length === 0) {
    throw new InvalidImageSourceError("Base64 payload is empty.");
  }

  // Cheap size guard before decoding: base64 is ~4/3 of binary size.
  const approxBytes = Math.floor((raw.length * 3) / 4);
  if (approxBytes > maxBytes) {
    throw new RequestTooLargeError("Base64 payload exceeds maximum allowed size.", {
      approxBytes,
      maxBytes,
    });
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(raw, "base64");
  } catch {
    throw new InvalidImageSourceError("Failed to decode base64 image.");
  }

  if (buffer.length === 0) {
    throw new InvalidImageSourceError("Decoded base64 image is empty.");
  }
  if (buffer.length > maxBytes) {
    throw new RequestTooLargeError("Decoded image exceeds maximum allowed size.", {
      bytes: buffer.length,
      maxBytes,
    });
  }

  return { buffer, mimeType };
}
