import client from "prom-client";

/**
 * Process-wide Prometheus registry. Default Node.js metrics (event loop lag,
 * GC, heap) are auto-collected.
 */
export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

export const httpRequestDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status"] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30],
  registers: [registry],
});

export const imageProcessDuration = new client.Histogram({
  name: "image_process_duration_seconds",
  help: "Per-platform image processing duration in seconds",
  labelNames: ["platform", "mode"] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
  registers: [registry],
});

export const bunnyUploadDuration = new client.Histogram({
  name: "bunny_upload_duration_seconds",
  help: "Bunny Storage PUT duration in seconds",
  labelNames: ["platform", "status"] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
  registers: [registry],
});

export const uploadpostDuration = new client.Histogram({
  name: "uploadpost_publish_duration_seconds",
  help: "upload-post.com publish duration in seconds",
  labelNames: ["status"] as const,
  buckets: [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30],
  registers: [registry],
});

export const cacheHits = new client.Counter({
  name: "asset_cache_hits_total",
  help: "Asset response-cache hits",
  labelNames: ["scope"] as const,
  registers: [registry],
});

export const cacheMisses = new client.Counter({
  name: "asset_cache_misses_total",
  help: "Asset response-cache misses",
  labelNames: ["scope"] as const,
  registers: [registry],
});

export const inflightRequests = new client.Gauge({
  name: "inflight_requests",
  help: "Number of in-flight HTTP requests",
  registers: [registry],
});
