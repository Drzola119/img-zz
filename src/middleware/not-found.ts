import type { Request, Response } from "express";
import { ERROR_CODES } from "../constants/error-codes";
import { sendError } from "../utils/response";

/**
 * 404 handler for unmatched routes.
 */
export function notFoundHandler(req: Request, res: Response): void {
  sendError(
    res,
    404,
    ERROR_CODES.VALIDATION_ERROR,
    `Route not found: ${req.method} ${req.originalUrl}`,
  );
}
