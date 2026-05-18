import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { ValidationError } from "../utils/errors";

/**
 * Validates `req.body` against the provided Zod schema. On success, the
 * parsed value replaces `req.body` so handlers receive the typed object.
 */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      }));
      next(new ValidationError("Request validation failed.", { issues: details }));
      return;
    }
    req.body = result.data;
    next();
  };
}
