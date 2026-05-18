import type { PlatformKey, PlatformSpec } from "../types/asset.types";

/**
 * Strongly typed platform matrix for supported social feed/post asset targets.
 * All dimensions are intended for primary feed/post placements.
 */
export const PLATFORM_SPECS: Readonly<Record<PlatformKey, PlatformSpec>> = Object.freeze({
  linkedin: {
    key: "linkedin",
    label: "LinkedIn",
    width: 1200,
    height: 1200,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  instagram: {
    key: "instagram",
    label: "Instagram",
    width: 1080,
    height: 1080,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  facebook: {
    key: "facebook",
    label: "Facebook",
    width: 1080,
    height: 1080,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  twitter: {
    key: "twitter",
    label: "Twitter / X",
    width: 1200,
    height: 675,
    aspectRatio: 1200 / 675,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  tiktok: {
    key: "tiktok",
    label: "TikTok",
    width: 1080,
    height: 1080,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  youtube: {
    key: "youtube",
    label: "YouTube",
    width: 1080,
    height: 1080,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  threads: {
    key: "threads",
    label: "Threads",
    width: 1080,
    height: 1080,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  pinterest: {
    key: "pinterest",
    label: "Pinterest",
    width: 1000,
    height: 1500,
    aspectRatio: 1000 / 1500,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  telegram: {
    key: "telegram",
    label: "Telegram",
    width: 1024,
    height: 1024,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  google_my_business: {
    key: "google_my_business",
    label: "Google Business Profile",
    width: 1200,
    height: 900,
    aspectRatio: 1200 / 900,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
  reddit: {
    key: "reddit",
    label: "Reddit",
    width: 1080,
    height: 1080,
    aspectRatio: 1,
    preferredFormat: "jpeg",
    allowBlurFill: true,
    allowSmartCrop: true,
    allowContainFallback: true,
  },
});

export const SUPPORTED_PLATFORMS: readonly PlatformKey[] = Object.freeze(
  Object.keys(PLATFORM_SPECS) as PlatformKey[],
);

/**
 * Returns a platform specification by key.
 */
export function getPlatformSpec(key: PlatformKey): PlatformSpec {
  return PLATFORM_SPECS[key];
}
