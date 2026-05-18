import sharp from "sharp";
import { env } from "./env";

/**
 * Configures Sharp for low-memory VPS environments.
 * - Disables Sharp's internal cache so heap stays predictable across many
 *   concurrent platform jobs (we manage memory at the pipeline level).
 * - Enables SIMD where available for ~20-30% faster transforms.
 * - Sets concurrency from env so libvips threads do not oversubscribe the CPU
 *   when we already run multiple platform jobs in parallel via p-limit.
 */
export function configureSharp(): void {
  sharp.cache(false);
  try {
    sharp.simd(true);
  } catch {
    // SIMD may not be available on all builds; ignore.
  }
  sharp.concurrency(env.SHARP_CONCURRENCY);
}
