// Rejects requests whose Host header is not an expected name. This stops DNS rebinding, where a website
// points its own domain at this machine so that the user's browser sends the site's requests here.
import type { MiddlewareHandler } from "hono";

import { createLogger } from "./util/log.ts";

const logger = createLogger("server");

/** Entry that disables the check. */
export const ANY_HOST = "*";

/** Default allowlist: the bind address and the loopback names. DNS cannot point any of these at another machine. */
export function defaultAllowedHosts(host: string, port: number): string[] {
  const names = new Set([host.toLowerCase(), "127.0.0.1", "localhost", "::1"]);
  return [...names].map((name) => {
    const bracketed = name.includes(":") && !name.startsWith("[") ? `[${name}]` : name;
    // Clients leave the default HTTP port out of the Host header.
    return port === 80 ? bracketed : `${bracketed}:${port}`;
  });
}

/** Parses a comma-separated allowlist. Returns the defaults if it has no entries. */
export function parseAllowedHosts(value: string | undefined, host: string, port: number): string[] {
  const entries = (value ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return entries.length > 0 ? entries : defaultAllowedHosts(host, port);
}

export function hostCheck(allowedHosts: readonly string[]): MiddlewareHandler {
  const allowed = new Set(allowedHosts);
  return async (c, next) => {
    const host = c.req.header("Host") ?? "";
    if (!allowed.has(ANY_HOST) && !allowed.has(host.toLowerCase())) {
      logger.warn({ host }, "Rejected request: Host header is not in MCPUPPET_ALLOWED_HOSTS");
      return c.json({ error: `Host "${host}" is not allowed. Add it to MCPUPPET_ALLOWED_HOSTS.` }, 403);
    }
    await next();
  };
}
