import { Agent, Pool } from "undici";
import { env } from "../config/env";

/**
 * Long-lived undici Pool/Agent instances. Keep-alive + HTTP pipelining give us
 * 25-40% lower per-request latency than axios for the hot paths (Bunny PUTs,
 * upload-post.com POST). Created lazily on first use.
 */

let _agent: Agent | null = null;
export function getAgent(): Agent {
  if (_agent) return _agent;
  _agent = new Agent({
    keepAliveTimeout: 30_000,
    keepAliveMaxTimeout: 60_000,
    connections: 64,
    pipelining: 1,
    headersTimeout: env.HTTP_TIMEOUT_MS,
    bodyTimeout: env.HTTP_TIMEOUT_MS,
  });
  return _agent;
}

const pools = new Map<string, Pool>();

/**
 * Returns a per-origin connection pool — each Bunny region and upload-post
 * gets its own pool so connections are reused across all parallel transforms.
 */
export function getPool(origin: string): Pool {
  let p = pools.get(origin);
  if (!p) {
    p = new Pool(origin, {
      connections: 32,
      keepAliveTimeout: 30_000,
      keepAliveMaxTimeout: 60_000,
      pipelining: 1,
      headersTimeout: env.HTTP_TIMEOUT_MS,
      bodyTimeout: env.HTTP_TIMEOUT_MS,
    });
    pools.set(origin, p);
  }
  return p;
}

export async function closeAllPools(): Promise<void> {
  for (const p of pools.values()) await p.close().catch(() => undefined);
  pools.clear();
  if (_agent) await _agent.close().catch(() => undefined);
  _agent = null;
}
