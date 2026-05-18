import type { ErrorCode } from "../constants/error-codes";

export type PlatformKey =
  | "linkedin"
  | "instagram"
  | "facebook"
  | "twitter"
  | "tiktok"
  | "youtube"
  | "threads"
  | "pinterest"
  | "telegram"
  | "google_my_business"
  | "reddit";

export type ProcessingMode =
  | "smart-crop"
  | "blur-fill"
  | "contain-white"
  | "contain-black"
  | "original";

export type ImageFormat = "jpeg" | "png" | "webp" | "avif";

export interface PlatformSpec {
  key: PlatformKey;
  label: string;
  width: number;
  height: number;
  aspectRatio: number;
  preferredFormat: ImageFormat;
  allowBlurFill: boolean;
  allowSmartCrop: boolean;
  allowContainFallback: boolean;
}

export interface ProcessingOptions {
  mode: ProcessingMode;
  enableBlurFillFallback: boolean;
  jpegQuality: number;
}

export interface SourceImageMetadata {
  width: number;
  height: number;
  format: string;
  byteLength: number;
}

export interface ProcessedAsset {
  buffer: Buffer;
  width: number;
  height: number;
  format: ImageFormat;
  modeApplied: ProcessingMode;
  blurFillUsed: boolean;
  upscalePrevented: boolean;
  warnings: string[];
}

export interface AlternateEncoding {
  format: "webp" | "avif";
  cdnUrl: string;
  bytes: number;
}

export interface PlatformSuccessResult {
  success: true;
  cdnUrl: string;
  alternates?: AlternateEncoding[];
  target: { width: number; height: number };
  output: { width: number; height: number; format: ImageFormat };
  modeRequested: ProcessingMode;
  modeApplied: ProcessingMode;
  blurFillUsed: boolean;
  upscalePrevented: boolean;
  warnings: string[];
  cached?: boolean;
}

export interface PlatformFailureResult {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
  };
}

export type PlatformResult = PlatformSuccessResult | PlatformFailureResult;

export interface ProcessAssetsResponse {
  success: boolean;
  clientId: string;
  jobId: string;
  source: {
    width: number;
    height: number;
    format: string;
  };
  summary: {
    requested: number;
    succeeded: number;
    failed: number;
  };
  results: Partial<Record<PlatformKey, PlatformSuccessResult>>;
  failures: Partial<Record<PlatformKey, PlatformFailureResult>>;
}
