import type { ChatMessage } from "@dudl/shared";
import { systemMessage } from "../chat";
import type { GameSocket } from "../types";

/**
 * Token bucket: holds up to `capacity` tokens and refills at `perSecond`.
 * Each action takes one token; with none left the action is refused. This
 * allows short bursts (up to `capacity`) while capping the sustained rate.
 */
export class TokenBucket {
  private tokens: number;
  private updatedAt: number;

  constructor(
    private readonly capacity: number,
    private readonly perSecond: number,
    now = Date.now(),
  ) {
    this.tokens = capacity;
    this.updatedAt = now;
  }

  take(now = Date.now()): boolean {
    const elapsed = Math.max(0, now - this.updatedAt) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.perSecond);
    this.updatedAt = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

type Category = "chat" | "draw" | "drawTools" | "room" | "game";

/**
 * Limits per socket. Generous enough that normal play never hits them: the
 * client sends drawing points at most 25 times a second, and people type
 * far slower than one message a second on average.
 */
export const RATE_LIMITS: Record<Category | "any", { capacity: number; perSecond: number }> = {
  chat: { capacity: 5, perSecond: 1 },
  draw: { capacity: 120, perSecond: 60 },
  drawTools: { capacity: 10, perSecond: 4 },
  room: { capacity: 6, perSecond: 0.5 },
  game: { capacity: 10, perSecond: 2 },
  /** Every event counts here too, including unknown ones. */
  any: { capacity: 200, perSecond: 100 },
};

/** A socket refused this many times within one window is disconnected. */
export const ABUSE_THRESHOLD = 150;
export const ABUSE_WINDOW_MS = 10_000;
const CHAT_WARNING_INTERVAL_MS = 3_000;

export function categoryOf(event: string): Category | null {
  if (event === "chat:send") return "chat";
  if (event === "draw:start" || event === "draw:points") return "draw";
  if (event.startsWith("draw:")) return "drawTools";
  if (event.startsWith("room:")) return "room";
  if (event.startsWith("game:")) return "game";
  return null;
}

/** Decides, per socket, whether each incoming event is allowed. Separate from Socket.IO so it can be unit tested. */
export class SocketRateLimiter {
  private readonly buckets = new Map<string, TokenBucket>();
  private violations = 0;
  private windowStart: number;

  /** `scale` multiplies every limit (1 = the real limits). */
  constructor(
    now = Date.now(),
    private readonly scale = 1,
  ) {
    this.windowStart = now;
  }

  private bucket(name: Category | "any", now: number): TokenBucket {
    let bucket = this.buckets.get(name);
    if (!bucket) {
      const { capacity, perSecond } = RATE_LIMITS[name];
      bucket = new TokenBucket(capacity * this.scale, perSecond * this.scale, now);
      this.buckets.set(name, bucket);
    }
    return bucket;
  }

  /** "ok", "limited" (drop this event), or "abusive" (disconnect the socket). */
  check(event: string, now = Date.now()): "ok" | "limited" | "abusive" {
    const category = categoryOf(event);
    const allowed = this.bucket("any", now).take(now) && (category === null || this.bucket(category, now).take(now));
    if (allowed) return "ok";

    if (now - this.windowStart > ABUSE_WINDOW_MS) {
      this.windowStart = now;
      this.violations = 0;
    }
    this.violations += 1;
    return this.violations > ABUSE_THRESHOLD ? "abusive" : "limited";
  }
}

const SLOW_DOWN = "You're doing that too quickly. Please slow down.";

/**
 * Socket.IO middleware that runs before every event handler. Refused events
 * never reach a handler. If the event expects a reply (an ack), the client is
 * told why instead of waiting for a timeout.
 */
export function applyRateLimits(socket: GameSocket, scale = 1): void {
  const limiter = new SocketRateLimiter(Date.now(), scale);
  let lastChatWarning = 0;

  socket.use((packet, next) => {
    const [event] = packet;
    const verdict = limiter.check(String(event));
    if (verdict === "ok") return next();

    if (verdict === "abusive") {
      console.warn(`[rate-limit] disconnecting ${socket.id}: too many refused events`);
      socket.disconnect(true);
      return;
    }

    const ack = packet[packet.length - 1];
    if (typeof ack === "function") (ack as (result: { ok: false; error: string }) => void)({ ok: false, error: SLOW_DOWN });

    const now = Date.now();
    if (event === "chat:send" && now - lastChatWarning > CHAT_WARNING_INTERVAL_MS) {
      lastChatWarning = now;
      const warning: ChatMessage = systemMessage("You're sending messages too quickly. Slow down a little.", "warning");
      socket.emit("chat:message", warning);
    }
  });
}
