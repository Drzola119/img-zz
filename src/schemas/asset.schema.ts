import { z } from "zod";
import { SUPPORTED_PLATFORMS } from "../config/platforms";
import type { PlatformKey } from "../types/asset.types";

const platformEnum = z.enum(SUPPORTED_PLATFORMS as unknown as [PlatformKey, ...PlatformKey[]]);

const processingOptionsSchema = z
  .object({
    mode: z
      .enum(["smart-crop", "blur-fill", "contain-white", "contain-black", "original"])
      .default("smart-crop"),
    enableBlurFillFallback: z.boolean().default(true),
    jpegQuality: z.number().int().min(40).max(100).default(90),
  })
  .default({
    mode: "smart-crop",
    enableBlurFillFallback: true,
    jpegQuality: 90,
  });

/**
 * Request schema for POST /api/v1/process-assets.
 * Defined once at module scope and reused per request.
 */
export const processAssetsRequestSchema = z
  .object({
    imageUrl: z.string().url().nullable().optional(),
    imageBase64: z.string().min(1).nullable().optional(),
    clientId: z.string().min(1).max(128),
    jobId: z.string().min(1).max(128),
    platforms: z.array(platformEnum).min(1, "At least one platform must be provided"),
    processingOptions: processingOptionsSchema,
  })
  .superRefine((val, ctx) => {
    const hasUrl = typeof val.imageUrl === "string" && val.imageUrl.length > 0;
    const hasB64 = typeof val.imageBase64 === "string" && val.imageBase64.length > 0;
    if (hasUrl === hasB64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Exactly one of imageUrl or imageBase64 must be provided.",
        path: ["imageUrl"],
      });
    }
  });

export type ProcessAssetsRequest = z.infer<typeof processAssetsRequestSchema>;
