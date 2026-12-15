import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { containsAnswer, isCloseGuess, isCorrectGuess, normalizeGuess } from "./guess";
import { drawerPoints, guesserPoints } from "./scoring";

describe("scoring", () => {
  test("guesser points scale from 500 (instant) down to 100 (last moment)", () => {
    assert.equal(guesserPoints(80_000, 80_000), 500);
    assert.equal(guesserPoints(40_000, 80_000), 300);
    assert.equal(guesserPoints(0, 80_000), 100);
    assert.equal(guesserPoints(-500, 80_000), 100, "clamped below");
    assert.equal(guesserPoints(90_000, 80_000), 500, "clamped above");
  });

  test("earlier guesses always earn at least as much", () => {
    let previous = Infinity;
    for (let left = 80_000; left >= 0; left -= 1_000) {
      const points = guesserPoints(left, 80_000);
      assert.ok(points <= previous);
      assert.equal(points % 5, 0, "rounded to 5");
      previous = points;
    }
  });

  test("drawer points are proportional to the share of guessers", () => {
    assert.equal(drawerPoints(3, 3), 300);
    assert.equal(drawerPoints(1, 3), 100);
    assert.equal(drawerPoints(2, 3), 200);
    assert.equal(drawerPoints(1, 4), 75);
    assert.equal(drawerPoints(0, 3), 0);
    assert.equal(drawerPoints(0, 0), 0);
  });
});

describe("guess matching", () => {
  test("normalisation ignores case, accents, punctuation and spacing", () => {
    assert.equal(normalizeGuess("  Ice-Cream!! "), "ice cream");
    assert.equal(normalizeGuess("Café"), "cafe");
  });

  test("correct guesses match regardless of formatting", () => {
    assert.ok(isCorrectGuess("ICE CREAM", "ice cream"));
    assert.ok(isCorrectGuess("icecream", "ice cream"));
    assert.ok(isCorrectGuess("yo yo", "yo-yo"));
    assert.ok(!isCorrectGuess("ice", "ice cream"));
    assert.ok(!isCorrectGuess("!!!", "cat"), "empty after normalising");
  });

  test("answers hidden inside longer messages are detected", () => {
    assert.ok(containsAnswer("is it a cat?", "cat"));
    assert.ok(containsAnswer("c a t", "cat"));
    assert.ok(containsAnswer("i love icecream", "ice cream"));
    assert.ok(!containsAnswer("dog", "cat"));
  });

  test("close guesses are one edit away from answers of 4+ letters", () => {
    assert.ok(isCloseGuess("elefant", "elephant") === false, "two edits");
    assert.ok(isCloseGuess("pengiun", "penguin") === false, "swap counts as two edits");
    assert.ok(isCloseGuess("penguim", "penguin"));
    assert.ok(isCloseGuess("pnguin", "penguin"));
    assert.ok(isCloseGuess("pengguin", "penguin"));
    assert.ok(!isCloseGuess("cot", "cat"), "short answers get no hints");
    assert.ok(!isCloseGuess("penguin", "penguin"), "exact is not close");
  });
});
