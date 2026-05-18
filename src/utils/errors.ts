import type { ErrorCode } from "../constants/error-codes";
import { ERROR_CODES } from "../constants/error-codes";

/**
 * Base application error carrying a stable machine-friendly code,
 * an HTTP status, and optional structured context for logging.
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly context?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    status = 500,
    context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.context = context;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.VALIDATION_ERROR, message, 400, context);
    this.name = "ValidationError";
  }
}

export class ImageFetchError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.IMAGE_FETCH_FAILED, message, 400, context);
    this.name = "ImageFetchError";
  }
}

export class InvalidImageSourceError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.INVALID_IMAGE_SOURCE, message, 400, context);
    this.name = "InvalidImageSourceError";
  }
}

export class ImageProcessingError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.IMAGE_PROCESSING_FAILED, message, 500, context);
    this.name = "ImageProcessingError";
  }
}

export class BunnyUploadError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.BUNNY_UPLOAD_FAILED, message, 502, context);
    this.name = "BunnyUploadError";
  }
}

export class RequestTooLargeError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.REQUEST_TOO_LARGE, message, 413, context);
    this.name = "RequestTooLargeError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized.", context?: Record<string, unknown>) {
    super(ERROR_CODES.UNAUTHORIZED, message, 401, context);
    this.name = "UnauthorizedError";
  }
}

export class UploadPostError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(ERROR_CODES.UPLOADPOST_PUBLISH_FAILED, message, 502, context);
    this.name = "UploadPostError";
  }
}
