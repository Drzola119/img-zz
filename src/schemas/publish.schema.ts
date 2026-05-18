import { z } from "zod";
import { processAssetsRequestSchema } from "./asset.schema";

/**
 * Request schema for POST /api/v1/publish.
 * Combines the resize request with upload-post.com publish parameters and
 * an optional `async` flag (forces enqueue when Redis is configured).
 */
export const publishRequestSchema = processAssetsRequestSchema.and(
  z.object({
    async: z.boolean().optional(),
    publish: z.object({
      user: z.string().min(1).max(128),
      title: z.string().max(2200).optional(),
      caption: z.string().max(2200).optional(),
      description: z.string().max(10_000).optional(),
      facebookPageId: z.string().max(128).optional(),
      pinterestBoardId: z.string().max(128).optional(),
      subreddit: z.string().max(128).optional(),
      flairId: z.string().max(128).optional(),
      asyncUpload: z.boolean().optional().default(true),
      scheduledDate: z.string().datetime().optional(),
      timezone: z.string().max(64).optional(),
    }),
  }),
);

export type PublishRequest = z.infer<typeof publishRequestSchema>;
