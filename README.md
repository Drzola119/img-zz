# Intelligent Asset Processing Engine

A production-grade image transformation microservice optimized for an 8GB Contabo VPS. Accepts images by URL or base64, generates platform-aware variants (Meta, TikTok, Google, Pinterest, Snap, Twitter, LinkedIn, YouTube, custom), uploads them in parallel to Bunny.net Storage, and returns clean JSON with CDN URLs.

```
[Hostinger Frontend] -> POST /api/v1/process-assets
        -> [VPS Engine: fetch -> sharp transform in memory -> bunny PUT in parallel]
        -> JSON { assets: [{ platform, size, cdnUrl, width, height, bytes, format }] }
```

## Why this is "super pro"

- Streamed input, in-memory processing, zero disk writes
- `sharp` with concurrency tuned to vCPU count, libvips cache disabled to keep RSS low
- Per-pipeline cloning (`image.clone()`) so we decode once and resize N times
- Bounded parallelism (`p-limit`) for both transforms and Bunny uploads
- SSRF-hardened URL fetcher (blocks loopback / private CIDRs / link-local / metadata IPs)
- Magic-byte sniffing (`file-type`) before trusting Content-Type
- Strict input cap (`MAX_INPUT_BYTES`, default 25MB), request timeout, abort signals
- Idempotent Bunny paths via deterministic SHA-256 content hash
- Helmet, CORS allowlist, gzip, request-id, structured `pino` logs, Zod validation
- Graceful shutdown (SIGTERM/SIGINT), unhandled-rejection guards
- Typed end-to-end, zero TypeScript errors

## Endpoints

- `GET  /api/v1/health`              - liveness + memory stats
- `POST /api/v1/process-assets`      - main pipeline
- `GET  /api/v1/platforms`           - list supported platform presets

### Request body

```json
{
  "source": { "type": "url", "url": "https://example.com/hero.png" },
  "targets": [
    { "platform": "meta",   "sizes": ["feed_square", "story"] },
    { "platform": "google", "sizes": ["display_medium_rectangle"] },
    { "platform": "custom", "sizes": [{ "name": "hero_2x", "width": 2400, "height": 1260 }] }
  ],
  "output": { "format": "jpeg", "quality": 82, "fit": "cover" },
  "folder": "campaign-2026-q2"
}
```

`source` can also be `{ "type": "base64", "data": "<base64>", "mime": "image/png" }`.

### Response

```json
{
  "ok": true,
  "requestId": "01J...",
  "data": {
    "assets": [
      {
        "platform": "meta",
        "size": "feed_square",
        "width": 1080,
        "height": 1080,
        "format": "jpeg",
        "bytes": 184221,
        "cdnUrl": "https://cdn.adsify.cloud/campaign-2026-q2/<hash>/meta/feed_square.jpg",
        "storagePath": "campaign-2026-q2/<hash>/meta/feed_square.jpg"
      }
    ],
    "errors": [],
    "stats": { "fetchMs": 312, "processMs": 480, "uploadMs": 612, "totalMs": 1410 }
  }
}
```

## Environment variables

Copy `.env.example` to `.env` and fill in:

| Var | Purpose |
|---|---|
| `PORT` | HTTP port (default 8080) |
| `BUNNY_STORAGE_ZONE` | Bunny storage zone name |
| `BUNNY_STORAGE_REGION` | e.g. `de`, `ny`, leave blank for default |
| `BUNNY_ACCESS_KEY` | Bunny storage password |
| `BUNNY_PULL_ZONE_HOST` | e.g. `cdn.adsify.cloud` |
| `MAX_INPUT_BYTES` | Hard input cap (default 26214400 = 25MB) |
| `SHARP_CONCURRENCY` | Threads per sharp pipeline (default = vCPU) |
| `MAX_PARALLEL_TRANSFORMS` | Concurrent resize ops (default 4) |
| `MAX_PARALLEL_UPLOADS` | Concurrent Bunny PUTs (default 6) |
| `HTTP_TIMEOUT_MS` | Outbound fetch timeout (default 15000) |
| `ALLOWED_ORIGINS` | Comma-separated CORS allowlist |
| `API_KEY` | Optional. If set, requires `x-api-key` header |

## Local dev

```bash
pnpm install
cp .env.example .env
pnpm dev
```

## Production on the 8GB VPS

```bash
pnpm install --prod=false
pnpm build
NODE_ENV=production pnpm start
```

Recommended supervisor: `pm2` or systemd. With `pm2`:

```bash
pm2 start dist/server.js --name asset-engine \
  --max-memory-restart 1500M \
  -i 2
```

Run 2-3 cluster workers max (sharp itself uses libvips threads). With 4 vCPU / 8GB, two workers leaves ample headroom for OS + Nginx.

### Suggested Nginx in front

- `client_max_body_size 30M;`
- `proxy_read_timeout 60s;`
- TLS via Let's Encrypt
- Reverse-proxy `image.adsify.cloud` -> `127.0.0.1:8080`

### Tuning notes for 8GB / sharp

- libvips cache is disabled (`sharp.cache(false)`) - large images otherwise pin RSS
- `SIMD` enabled
- Per-request `pipeline.clone()` decode-once / resize-N pattern
- `MAX_INPUT_BYTES=25MB` keeps a single request well under 200MB peak RSS
- `MAX_PARALLEL_TRANSFORMS=4` * worst-case ~120MB = ~480MB ceiling per worker

## Project layout

```
src/
  config/        env, platform presets, sharp init
  constants/     error codes
  controllers/   thin HTTP handlers
  middleware/    validate, error-handler, not-found
  routes/        express routers
  schemas/       zod request schemas
  services/      fetch, process, bunny upload, pipeline orchestrator
  types/         shared TS types
  utils/         logger, errors, response, aspect-ratio, buffer
  app.ts         express composition
  server.ts     bootstrap + graceful shutdown
```
