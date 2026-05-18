import { createHash } from "node:crypto";

/**
 * Deterministic short hash used to build idempotent CDN paths.
 * We hash content + variant params so repeated calls map to the same Bunny
 * Storage object. Bunny serves the cached CDN object instantly on re-runs.
 */
export function shortHash(...parts: (string | number | Buffer)[]): string {
  const h = createHash("sha256");
  for (const p of parts) {
    if (Buffer.isBuffer(p)) h.update(p);
    else h.update(String(p));
    h.update("\x1f");
  }
  return h.digest("hex").slice(0, 16);
}
