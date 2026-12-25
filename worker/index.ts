/**
 * Cloudflare Worker for playdudl.me.
 *
 * - fetch: serves the built client from static assets (index.html for unknown paths).
 * - scheduled: pings the game server on a cron (see wrangler.jsonc) so Render's
 *   free plan, which sleeps after 15 idle minutes, stays awake while people play.
 */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SERVER_URL: string;
}

interface ScheduledController {
  readonly cron: string;
  readonly scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const PING_TIMEOUT_MS = 60_000;

export async function pingServer(serverUrl: string): Promise<{ ok: boolean; status: number | null }> {
  try {
    const response = await fetch(new URL("/health", serverUrl), {
      headers: { "user-agent": "dudl-keep-awake" },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: null };
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.ASSETS.fetch(request);
  },

  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(
      pingServer(env.SERVER_URL).then(({ ok, status }) => {
        if (!ok) console.warn(`Keep-awake ping failed (status ${status ?? "no response"})`);
      }),
    );
  },
};
