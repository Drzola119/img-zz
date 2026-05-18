/* eslint-disable no-console */
/**
 * Tiny CLI for managing API keys in the SQLite store.
 *
 *   pnpm exec tsx src/cli/api-keys.ts create --client acme --label "Hostinger frontend" --rate 120 --quota 50000
 *   pnpm exec tsx src/cli/api-keys.ts list [--client acme]
 *   pnpm exec tsx src/cli/api-keys.ts revoke <plain-key>
 */
import { createKey, listKeys, revokeKey } from "../db/api-key.repo";

function parseFlags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : "true";
      out[key] = val;
    }
  }
  return out;
}

function main(): void {
  const [, , cmd, ...rest] = process.argv;
  if (!cmd) {
    console.error("Usage: api-keys.ts <create|list|revoke> [...]");
    process.exit(1);
  }
  if (cmd === "create") {
    const f = parseFlags(rest);
    if (!f.client) {
      console.error("--client is required");
      process.exit(1);
    }
    const { plainKey, record } = createKey({
      clientId: f.client,
      label: f.label,
      rateLimitPerMin: f.rate ? Number(f.rate) : undefined,
      monthlyQuota: f.quota ? Number(f.quota) : undefined,
    });
    console.log("API KEY (store this — it will not be shown again):");
    console.log("  ", plainKey);
    console.log("Record:", record);
    return;
  }
  if (cmd === "list") {
    const f = parseFlags(rest);
    const rows = listKeys(f.client);
    console.table(
      rows.map((r) => ({
        id: r.id,
        clientId: r.clientId,
        label: r.label,
        scopes: r.scopes.join(","),
        rate: r.rateLimitPerMin,
        quota: r.monthlyQuota,
        used: r.monthlyUsed,
        revoked: Boolean(r.revokedAt),
      })),
    );
    return;
  }
  if (cmd === "revoke") {
    const plain = rest[0];
    if (!plain) {
      console.error("Usage: revoke <plain-key>");
      process.exit(1);
    }
    console.log(revokeKey(plain) ? "Revoked." : "No active key matched.");
    return;
  }
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}

main();
