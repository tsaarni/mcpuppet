import { parseAllowedHosts } from "./host-check.ts";
import { detectChromeExecutable } from "./platform.ts";

// Reads all runtime configuration from environment variables and exports a single typed config object.
const envNumber = (name: string, fallback: number): number => {
  const parsed = Number(process.env[name]);
  return process.env[name] && !Number.isNaN(parsed) ? parsed : fallback;
};

const envBoolean = (name: string, fallback: boolean): boolean =>
  process.env[name] ? process.env[name].toLowerCase() === "true" : fallback;

// Empty means follow the system theme.
const envColorScheme = (name: string): "dark" | "light" | "" => {
  const value = (process.env[name] ?? "").toLowerCase();
  if (value === "" || value === "dark" || value === "light") return value;
  throw new Error(`Invalid ${name}: "${process.env[name]}" (expected "dark", "light" or empty)`);
};

const port = envNumber("MCPUPPET_PORT", 5420);
const host = process.env.MCPUPPET_HOST ?? "127.0.0.1";

export const config = {
  headless: envBoolean("MCPUPPET_HEADLESS", false),
  colorScheme: envColorScheme("MCPUPPET_COLOR_SCHEME"),
  slowMo: envNumber("MCPUPPET_SLOW_MO", 0),
  maxConnections: envNumber("MCPUPPET_MAX_CONNECTIONS", 10),
  requestTimeoutMs: envNumber("MCPUPPET_REQUEST_TIMEOUT_MS", 15000),
  settleDelayMs: envNumber("MCPUPPET_SETTLE_DELAY_MS", 200),
  maxRedirects: envNumber("MCPUPPET_MAX_REDIRECTS", 5),
  searchBackend: process.env.MCPUPPET_SEARCH_BACKEND ?? "duckduckgo",
  sessionIdleTimeoutMs: envNumber("MCPUPPET_SESSION_IDLE_TIMEOUT_MS", 3600000),
  sessionDebugDir: process.env.MCPUPPET_SESSION_DEBUG_DIR ?? "",
  executablePath: process.env.MCPUPPET_EXECUTABLE_PATH ?? detectChromeExecutable(), // If unset, auto-detect system Chrome; fall back to Puppeteer's bundled browser.
  userDataDir: process.env.MCPUPPET_USER_DATA_DIR ?? "./.browser-data",
  port,
  host,
  allowedHosts: parseAllowedHosts(process.env.MCPUPPET_ALLOWED_HOSTS, host, port),
  authToken: process.env.MCPUPPET_AUTH_TOKEN ?? "",
  devtoolsMcp: envBoolean("MCPUPPET_DEVTOOLS_MCP", true),
} as const;
