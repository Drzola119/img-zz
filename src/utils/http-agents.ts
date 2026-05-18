import http from "node:http";
import https from "node:https";

/**
 * Reusable keep-alive agents. Bunny.net storage and upload-post.com both live
 * behind TLS endpoints we hit dozens of times per request — keep-alive
 * eliminates the TLS handshake cost on every PUT.
 */
export const httpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: 64,
  maxFreeSockets: 16,
});

export const httpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: 64,
  maxFreeSockets: 16,
});
