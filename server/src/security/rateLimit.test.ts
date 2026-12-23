import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ABUSE_THRESHOLD, RATE_LIMITS, SocketRateLimiter, TokenBucket, categoryOf } from "./rateLimit";

describe("TokenBucket", () => {
  test("allows a burst up to capacity, then refuses", () => {
    const bucket = new TokenBucket(3, 1, 0);
    assert.deepEqual([0, 0, 0, 0].map((t) => bucket.take(t)), [true, true, true, false]);
  });

  test("refills over time at the given rate, never above capacity", () => {
    const bucket = new TokenBucket(2, 1, 0);
    bucket.take(0);
    bucket.take(0);
    assert.equal(bucket.take(500), false, "half a token is not enough");
    assert.equal(bucket.take(1000), true, "one second later a token is back");
    assert.equal(bucket.take(60_000), true);
    assert.equal(bucket.take(60_000), true);
    assert.equal(bucket.take(60_000), false, "capped at capacity");
  });
});

describe("SocketRateLimiter", () => {
  test("events are grouped into categories", () => {
    assert.equal(categoryOf("chat:send"), "chat");
    assert.equal(categoryOf("draw:points"), "draw");
    assert.equal(categoryOf("draw:undo"), "drawTools");
    assert.equal(categoryOf("room:join"), "room");
    assert.equal(categoryOf("game:start"), "game");
    assert.equal(categoryOf("whatever"), null);
  });

  test("chat allows a short burst then about one message a second", () => {
    const limiter = new SocketRateLimiter(0);
    const burst = Array.from({ length: RATE_LIMITS.chat.capacity + 1 }, () => limiter.check("chat:send", 0));
    assert.deepEqual(burst.slice(0, -1), Array(RATE_LIMITS.chat.capacity).fill("ok"));
    assert.equal(burst.at(-1), "limited");
    assert.equal(limiter.check("chat:send", 1000), "ok");
  });

  test("normal drawing (25 batches a second plus new strokes) is never limited", () => {
    const limiter = new SocketRateLimiter(0);
    for (let ms = 0; ms < 60_000; ms += 40) {
      assert.equal(limiter.check("draw:points", ms), "ok");
      if (ms % 200 === 0) assert.equal(limiter.check("draw:start", ms), "ok");
    }
  });

  test("categories are independent: spamming chat does not block drawing", () => {
    const limiter = new SocketRateLimiter(0);
    for (let i = 0; i < 20; i++) limiter.check("chat:send", 0);
    assert.equal(limiter.check("draw:points", 0), "ok");
  });

  test("sustained flooding is reported as abusive", () => {
    const limiter = new SocketRateLimiter(0);
    let verdict = "ok";
    for (let i = 0; i < RATE_LIMITS.chat.capacity + ABUSE_THRESHOLD + 1; i++) verdict = limiter.check("chat:send", 0);
    assert.equal(verdict, "abusive");
  });
});
