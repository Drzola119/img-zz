import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES } from "../constants/error-codes";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";
import { sendError } from "../utils/response";

/**
 * Global error handler. Translates known AppError instances into structured
 * API responses, and masks any unknown error as a 500 INTERNAL_SERVER_ERROR.
 * Stack traces are never exposed to clients.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    logger.warn(
      {
        code: err.code,
        status: err.status,
        message: err.message,
        context: err.context,
        method: req.method,
        url: req.originalUrl,
      },
      "Handled application error",
    );
    sendError(res, err.status, err.code, err.message, err.context);
    return;
  }

  const message = err instanceof Error ? err.message : "Unknown error";
  logger.error(
    {
      err: message,
      method: req.method,
      url: req.originalUrl,
    },
    "Unhandled internal error",
  );
  sendError(res, 500, ERROR_CODES.INTERNAL_SERVER_ERROR, "Internal server error.");
}
