import type { IncomingMessage, ServerResponse } from "node:http";
import { LEADERBOARD_DEFAULT_LIMIT, LEADERBOARD_MAX_LIMIT, type LeaderboardResponse } from "@dudl/shared";
import type { Leaderboard } from "./leaderboard";

export interface HttpDeps {
  clientOrigins: readonly string[];
  leaderboard: Leaderboard;
  stats: () => Record<string, unknown>;
}

/**
 * Plain HTTP routes next to Socket.IO:
 *   GET /health           liveness check for the host
 *   GET /api/leaderboard  all-time top players (?limit=1..50)
 */
export function createHttpHandler(deps: HttpDeps) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    const url = new URL(req.url ?? "/", "http://localhost");
    allowCors(req, res, deps.clientOrigins);

    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" });
      res.end();
      return;
    }
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });

    if (url.pathname === "/health") return sendJson(res, 200, { ok: true, uptime: process.uptime(), ...deps.stats() });

    if (url.pathname === "/api/leaderboard") {
      const limit = parseLimit(url.searchParams.get("limit"));
      deps.leaderboard
        .top(limit)
        .then((entries) => {
          const body: LeaderboardResponse = { entries };
          sendJson(res, 200, body, { "Cache-Control": "no-cache" });
        })
        .catch((err: unknown) => {
          console.error("[http] leaderboard failed:", err);
          sendJson(res, 503, { error: "The leaderboard is unavailable right now." });
        });
      return;
    }

    sendJson(res, 404, { error: "Not found." });
  };
}

/** Echoes the Origin header back only when it is one of the allowed client origins. */
function allowCors(req: IncomingMessage, res: ServerResponse, origins: readonly string[]): void {
  const origin = req.headers.origin;
  if (origin && origins.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
}

function parseLimit(raw: string | null): number {
  const n = Number(raw ?? LEADERBOARD_DEFAULT_LIMIT);
  if (!Number.isInteger(n)) return LEADERBOARD_DEFAULT_LIMIT;
  return Math.min(LEADERBOARD_MAX_LIMIT, Math.max(1, n));
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}
