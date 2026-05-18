import sharp from "sharp";
import { env } from "../config/env";
import type {
  ImageFormat,
  PlatformSpec,
  ProcessedAsset,
  ProcessingMode,
  ProcessingOptions,
  SourceImageMetadata,
} from "../types/asset.types";
import { ImageProcessingError, InvalidImageSourceError } from "../utils/errors";
import { isAspectRatioMismatch } from "../utils/aspect-ratio";

const BLUR_SIGMA = 30;

export async function readSourceMetadata(buffer: Buffer): Promise<SourceImageMetadata> {
  try {
    const meta = await sharp(buffer, { failOn: "error" }).metadata();
    if (!meta.width || !meta.height || !meta.format) {
      throw new InvalidImageSourceError("Source image metadata is incomplete.");
    }
    return {
      width: meta.width,
      height: meta.height,
      format: meta.format,
      byteLength: buffer.length,
    };
  } catch (err) {
    if (err instanceof InvalidImageSourceError) throw err;
    throw new InvalidImageSourceError("Source image could not be decoded.", {
      reason: err instanceof Error ? err.message : "unknown",
    });
  }
}

export interface PreparedSource {
  buffer: Buffer;
  width: number;
  height: number;
  originalMeta: SourceImageMetadata;
  downscaled: boolean;
  /** Heuristic: small color palette + sharp edges (likely text/logo). When true
   *  we encode JPEGs with 4:4:4 chroma to preserve crisp edges. */
  preferHighChroma: boolean;
}

/**
 * Decodes the raw source ONCE, EXIF-rotates, downscales to MAX_SOURCE_DIMENSION,
 * AND classifies content (photo vs logo/text) so each platform can pick the
 * right chroma subsampling without re-running expensive analysis per platform.
 */
export async function prepareSource(rawBuffer: Buffer): Promise<PreparedSource> {
  const originalMeta = await readSourceMetadata(rawBuffer);
  const limit = env.MAX_SOURCE_DIMENSION;
  const needsDownscale = originalMeta.width > limit || originalMeta.height > limit;

  let pipeline = sharp(rawBuffer, { failOn: "error" }).rotate().toColourspace("srgb");
  if (needsDownscale) {
    pipeline = pipeline.resize({
      width: limit,
      height: limit,
      fit: "inside",
      withoutEnlargement: true,
    });
  }
  const { data, info } = await pipeline
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });

  // Cheap palette analysis on a 64x64 thumbnail. Logos/text screenshots
  // collapse to <~8 dominant bins; photographs spread across many.
  const preferHighChroma = await detectHighChromaContent(data);

  return {
    buffer: data,
    width: info.width,
    height: info.height,
    originalMeta,
    downscaled: needsDownscale,
    preferHighChroma,
  };
}

async function detectHighChromaContent(prepared: Buffer): Promise<boolean> {
  try {
    const { data, info } = await sharp(prepared)
      .resize(64, 64, { fit: "inside" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const bins = new Set<number>();
    const stride = info.channels;
    for (let i = 0; i < data.length; i += stride) {
      // 4-bit-per-channel quantization: 4096 possible bins.
      const r = data[i] >> 4;
      const g = data[i + 1] >> 4;
      const b = data[i + 2] >> 4;
      bins.add((r << 8) | (g << 4) | b);
      if (bins.size > 64) return false; // photo-like
    }
    return bins.size <= 64;
  } catch {
    return false;
  }
}

export function resolveProcessingStrategy(
  source: SourceImageMetadata,
  spec: PlatformSpec,
  options: ProcessingOptions,
): { mode: ProcessingMode; reasons: string[] } {
  const reasons: string[] = [];
  let mode: ProcessingMode = options.mode;

  if (mode === "smart-crop" && !spec.allowSmartCrop) {
    mode = spec.allowContainFallback ? "contain-white" : "original";
    reasons.push(`Platform ${spec.key} does not allow smart-crop; falling back to ${mode}.`);
  }
  if (mode === "blur-fill" && !spec.allowBlurFill) {
    mode = spec.allowContainFallback ? "contain-white" : "original";
    reasons.push(`Platform ${spec.key} does not allow blur-fill; falling back to ${mode}.`);
  }

  if (mode === "smart-crop" && options.enableBlurFillFallback && spec.allowBlurFill) {
    const sourceRatio = source.width / source.height;
    if (isAspectRatioMismatch(sourceRatio, spec.aspectRatio)) {
      mode = "blur-fill";
      reasons.push("Aspect ratio mismatch triggered blur-fill fallback.");
    }
  }

  return { mode, reasons };
}

function wouldUpscale(source: SourceImageMetadata, spec: PlatformSpec): boolean {
  return source.width < spec.width || source.height < spec.height;
}

function encodeJpeg(
  pipeline: sharp.Sharp,
  quality: number,
  preferHighChroma: boolean,
): Promise<Buffer> {
  return pipeline
    .jpeg({
      quality,
      mozjpeg: true,
      // Auto-pick chroma: 4:4:4 keeps crisp edges on logos/text; 4:2:0 saves
      // ~15% bytes on photos with no perceptible loss.
      chromaSubsampling: preferHighChroma ? "4:4:4" : "4:2:0",
    })
    .toBuffer();
}

async function transformSmartCrop(
  prepared: PreparedSource,
  spec: PlatformSpec,
  quality: number,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const out = await encodeJpeg(
    sharp(prepared.buffer, { failOn: "error" }).resize({
      width: spec.width,
      height: spec.height,
      fit: "cover",
      position: sharp.strategy.attention,
      withoutEnlargement: false,
    }),
    quality,
    prepared.preferHighChroma,
  );
  return { buffer: out, width: spec.width, height: spec.height };
}

async function transformContain(
  prepared: PreparedSource,
  spec: PlatformSpec,
  quality: number,
  background: { r: number; g: number; b: number },
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const out = await encodeJpeg(
    sharp(prepared.buffer, { failOn: "error" }).resize({
      width: spec.width,
      height: spec.height,
      fit: "contain",
      background: { ...background, alpha: 1 },
      withoutEnlargement: false,
    }),
    quality,
    prepared.preferHighChroma,
  );
  return { buffer: out, width: spec.width, height: spec.height };
}

async function transformBlurFill(
  prepared: PreparedSource,
  spec: PlatformSpec,
  quality: number,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const bgScale = 0.25;
  const bgW = Math.max(64, Math.round(spec.width * bgScale));
  const bgH = Math.max(64, Math.round(spec.height * bgScale));

  const small = await sharp(prepared.buffer, { failOn: "error" })
    .resize({ width: bgW, height: bgH, fit: "cover", position: "centre" })
    .blur(BLUR_SIGMA * bgScale)
    .removeAlpha()
    .toBuffer();

  const background = await sharp(small)
    .resize({ width: spec.width, height: spec.height, fit: "fill" })
    .toBuffer();

  const foreground = await sharp(prepared.buffer, { failOn: "error" })
    .resize({
      width: spec.width,
      height: spec.height,
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  const out = await encodeJpeg(
    sharp(background).composite([{ input: foreground, gravity: "centre" }]),
    quality,
    prepared.preferHighChroma,
  );
  return { buffer: out, width: spec.width, height: spec.height };
}

async function transformOriginal(
  prepared: PreparedSource,
  quality: number,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const out = await encodeJpeg(
    sharp(prepared.buffer, { failOn: "error" }),
    quality,
    prepared.preferHighChroma,
  );
  return { buffer: out, width: prepared.width, height: prepared.height };
}

export async function processForPlatform(
  prepared: PreparedSource,
  spec: PlatformSpec,
  options: ProcessingOptions,
): Promise<ProcessedAsset> {
  const warnings: string[] = [];
  const strategy = resolveProcessingStrategy(prepared.originalMeta, spec, options);
  warnings.push(...strategy.reasons);

  let modeApplied: ProcessingMode = strategy.mode;
  let blurFillUsed = false;
  let upscalePrevented = false;

  if (modeApplied !== "original" && wouldUpscale(prepared.originalMeta, spec)) {
    upscalePrevented = true;
    modeApplied = "original";
    warnings.push(
      `Source (${prepared.originalMeta.width}x${prepared.originalMeta.height}) is smaller than target (${spec.width}x${spec.height}); upscaling prevented.`,
    );
  }

  const quality = options.jpegQuality;

  const runStrategy = async (
    mode: ProcessingMode,
  ): Promise<{ buffer: Buffer; width: number; height: number; format: "jpeg" }> => {
    switch (mode) {
      case "smart-crop": {
        const r = await transformSmartCrop(prepared, spec, quality);
        return { ...r, format: "jpeg" };
      }
      case "blur-fill": {
        const r = await transformBlurFill(prepared, spec, quality);
        blurFillUsed = true;
        return { ...r, format: "jpeg" };
      }
      case "contain-white": {
        const r = await transformContain(prepared, spec, quality, { r: 255, g: 255, b: 255 });
        return { ...r, format: "jpeg" };
      }
      case "contain-black": {
        const r = await transformContain(prepared, spec, quality, { r: 0, g: 0, b: 0 });
        return { ...r, format: "jpeg" };
      }
      case "original": {
        const r = await transformOriginal(prepared, quality);
        return { ...r, format: "jpeg" };
      }
      default: {
        const exhaustive: never = mode;
        throw new ImageProcessingError(`Unsupported processing mode: ${String(exhaustive)}`);
      }
    }
  };

  try {
    const result = await runStrategy(modeApplied);
    return {
      buffer: result.buffer,
      width: result.width,
      height: result.height,
      format: result.format,
      modeApplied,
      blurFillUsed,
      upscalePrevented,
      warnings,
    };
  } catch (primaryErr) {
    const primaryMessage = primaryErr instanceof Error ? primaryErr.message : "unknown";
    warnings.push(`Primary strategy "${modeApplied}" failed: ${primaryMessage}`);

    const fallbacks: ProcessingMode[] = [];
    if (modeApplied === "blur-fill") fallbacks.push("smart-crop", "original");
    else if (modeApplied === "smart-crop") fallbacks.push("original");
    else fallbacks.push("original");

    for (const fb of fallbacks) {
      try {
        blurFillUsed = false;
        const result = await runStrategy(fb);
        warnings.push(`Recovered using fallback strategy "${fb}".`);
        return {
          buffer: result.buffer,
          width: result.width,
          height: result.height,
          format: result.format,
          modeApplied: fb,
          blurFillUsed: fb === "blur-fill",
          upscalePrevented,
          warnings,
        };
      } catch (fbErr) {
        warnings.push(
          `Fallback "${fb}" failed: ${fbErr instanceof Error ? fbErr.message : "unknown"}`,
        );
      }
    }

    throw new ImageProcessingError("All processing strategies failed for platform.", {
      platform: spec.key,
    });
  }
}

/**
 * Re-encodes an already-resized JPEG buffer into AVIF or WebP for downstream
 * surfaces (your own previews, dashboards). Cheaper than a full re-resize
 * because we feed it the already-sized intermediate.
 */
export async function reencodeAlternate(
  jpegBuffer: Buffer,
  format: Exclude<ImageFormat, "jpeg">,
): Promise<Buffer> {
  const pipeline = sharp(jpegBuffer);
  if (format === "webp") return pipeline.webp({ quality: 78, effort: 4 }).toBuffer();
  return pipeline.avif({ quality: 55, effort: 4 }).toBuffer();
}
