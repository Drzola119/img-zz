/**
 * Aspect-ratio threshold beyond which a smart-crop would discard
 * a meaningful portion of the source image. Tuned conservatively
 * so subjects rarely get cropped out of feed posts.
 */
export const ASPECT_RATIO_MISMATCH_THRESHOLD = 0.18;

/**
 * Returns true when the relative difference between two aspect ratios
 * exceeds the configured mismatch threshold.
 */
export function isAspectRatioMismatch(
  sourceRatio: number,
  targetRatio: number,
  threshold: number = ASPECT_RATIO_MISMATCH_THRESHOLD,
): boolean {
  if (!Number.isFinite(sourceRatio) || sourceRatio <= 0) return false;
  if (!Number.isFinite(targetRatio) || targetRatio <= 0) return false;
  const diff = Math.abs(sourceRatio - targetRatio) / targetRatio;
  return diff >= threshold;
}
