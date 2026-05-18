/**
 * Maps our internal PlatformKey values to the exact platform identifiers
 * accepted by upload-post.com's POST /api/upload_photos endpoint.
 *
 * Upload-Post's documented platform identifiers (photo endpoint subset):
 *   tiktok, instagram, linkedin, facebook, x, threads, pinterest, bluesky
 *
 * Notes:
 *  - YouTube does not accept photo posts; mapped to null.
 *  - Reddit accepts photos; mapped to "reddit".
 *  - Telegram and Google Business Profile are not supported by upload-post's
 *    photo endpoint — mapped to null and reported as warnings.
 */
import type { PlatformKey } from "../types/asset.types";

export type UploadPostPhotoPlatform =
  | "tiktok"
  | "instagram"
  | "linkedin"
  | "facebook"
  | "x"
  | "threads"
  | "pinterest"
  | "bluesky"
  | "reddit";

export const PLATFORM_TO_UPLOADPOST: Readonly<
  Record<PlatformKey, UploadPostPhotoPlatform | null>
> = Object.freeze({
  linkedin: "linkedin",
  instagram: "instagram",
  facebook: "facebook",
  twitter: "x",
  tiktok: "tiktok",
  youtube: null,
  threads: "threads",
  pinterest: "pinterest",
  telegram: null,
  google_my_business: null,
  reddit: "reddit",
});
