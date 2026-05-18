import "express";
import type { ApiKeyRecord } from "../db/api-key.repo";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      apiKey?: ApiKeyRecord;
      client?: { id: string };
    }
  }
}

export {};
