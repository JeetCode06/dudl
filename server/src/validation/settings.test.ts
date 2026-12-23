import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseWordList } from "@dudl/shared";
import { parseSettingsUpdate } from "./settings";

describe("parseSettingsUpdate", () => {
  test("accepts allowed values", () => {
    assert.deepEqual(
      parseSettingsUpdate({ rounds: 5, drawTimeSec: 60, hints: 0, wordSource: "mixed", difficulty: "hard", isPublic: true }),
      { rounds: 5, drawTimeSec: 60, hints: 0, wordSource: "mixed", difficulty: "hard", isPublic: true },
    );
  });

  test("drops unknown keys and disallowed values", () => {
    assert.deepEqual(parseSettingsUpdate({ rounds: 7, hints: 9, wordSource: "all", isPublic: "yes", revealTimeSec: 1, drawTimeSec: 30 }), {
      drawTimeSec: 30,
    });
    assert.equal(parseSettingsUpdate({ rounds: "3" }), null);
    assert.equal(parseSettingsUpdate({ difficulty: "extreme" }), null);
    assert.equal(parseSettingsUpdate(null), null);
  });
});

describe("parseWordList", () => {
  test("splits on commas and new lines, normalises and de-duplicates", () => {
    const { words, invalid } = parseWordList("Ice  Cream, Café\nyo-yo,  , ice cream, Rocket");
    assert.deepEqual(words, ["ice cream", "cafe", "yo-yo", "rocket"]);
    assert.deepEqual(invalid, []);
  });

  test("rejects entries the guess checker could not match", () => {
    const { words, invalid } = parseWordList("ok, hello!, a--b, -dash, " + "x".repeat(31));
    assert.deepEqual(words, ["ok"]);
    assert.equal(invalid.length, 4);
  });
});
