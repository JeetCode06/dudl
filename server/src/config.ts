import "dotenv/config";
import { fileURLToPath } from "node:url";
import { DEFAULT_RECONNECT_GRACE_MS } from "@dudl/shared";

/** Reads settings from environment variables (server/.env in dev, the host's env in production). */
function readPort(raw: string | undefined, fallback: number): number {
  const port = Number(raw ?? fallback);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${raw}`);
  }
  return port;
}

export const config = {
  port: readPort(process.env.PORT, 3001),
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    // Browsers send origins without a trailing slash, so "https://x.dev/" would never match.
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean),
  /** How long a disconnected player's seat is held. Lowered in tests. */
  reconnectGraceMs: Number(process.env.RECONNECT_GRACE_MS ?? DEFAULT_RECONNECT_GRACE_MS),
  /** Multiplies every rate limit. Keep at 1 in production; raised only by automated tests. */
  rateLimitScale: Math.max(1, Number(process.env.RATE_LIMIT_SCALE ?? 1) || 1),
  /** PostgreSQL connection string. When unset, a local SQLite file is used instead. */
  databaseUrl: process.env.DATABASE_URL || undefined,
  /** SQLite file location. Defaults to server/data/dudl.sqlite (git-ignored). */
  sqlitePath: process.env.SQLITE_PATH || fileURLToPath(new URL("../data/dudl.sqlite", import.meta.url)),
} as const;
