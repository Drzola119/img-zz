import express, { type Express, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import { uid } from "uid";
import { env } from "./config/env";
import { configureSharp } from "./config/sharp";
import { getDb } from "./db/sqlite";
import { initSentry, Sentry } from "./config/sentry";
import { assertBunnyConfigured } from "./services/bunny-upload.service";
import { healthRouter } from "./routes/health.routes";
import { assetRouter } from "./routes/asset.routes";
import { publishRouter } from "./routes/publish.routes";
import { jobsRouter } from "./routes/jobs.routes";
import { metricsRouter } from "./routes/metrics.routes";
import { errorHandler } from "./middleware/error-handler";
import { notFoundHandler } from "./middleware/not-found";
import { apiKeyGuard } from "./middleware/api-key";
import { apiRateLimiter } from "./middleware/rate-limit";
import { metricsMiddleware } from "./middleware/metrics";
import { logger } from "./utils/logger";

/**
 * Builds the Express application. Performs startup-time validation of
 * Bunny configuration, Sharp tuning, SQLite migrations, and Sentry init so
 * misconfiguration fails fast.
 */
export function createApp(): Express {
  initSentry();
  assertBunnyConfigured();
  configureSharp();
  // Ensure the SQLite file exists + WAL mode is enabled before any request.
  getDb();

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  app.use(compression());

  const corsOriginRaw = env.CORS_ORIGINS.trim();
  if (corsOriginRaw === "*") {
    app.use(cors());
  } else {
    const allowList = corsOriginRaw.split(",").map((s) => s.trim()).filter(Boolean);
    app.use(
      cors({
        origin: (origin, cb) => {
          if (!origin) return cb(null, true);
          if (allowList.includes(origin)) return cb(null, true);
          return cb(new Error(`CORS: origin ${origin} not allowed.`));
        },
        credentials: false,
      }),
    );
  }

  app.use(express.json({ limit: env.JSON_BODY_LIMIT_BYTES }));
  app.use(metricsMiddleware);

  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.requestId = uid(16);
    logger.debug(
      { requestId: req.requestId, method: req.method, url: req.originalUrl },
      "Incoming request",
    );
    next();
  });

  // Public ops endpoints stay outside auth + rate limiting.
  app.use(healthRouter);
  app.use(metricsRouter);

  // API surface: rate-limit -> auth -> routes.
  app.use("/api", apiRateLimiter);
  app.use("/api", apiKeyGuard);
  app.use("/api/v1", assetRouter);
  app.use("/api/v1", publishRouter);
  app.use("/api/v1", jobsRouter);

  app.use(notFoundHandler);

  // Sentry error capture (only if DSN configured) MUST run before our handler.
  if (env.SENTRY_DSN) {
    app.use(((err: unknown, _req: Request, _res: Response, next: NextFunction) => {
      Sentry.captureException(err);
      next(err);
    }) as express.ErrorRequestHandler);
  }
  app.use(errorHandler);

  return app;
}
