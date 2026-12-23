import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Standing } from "@dudl/shared";
import { Leaderboard } from "./leaderboard";
import { MemoryStore } from "./store/memory";

const standing = (nickname: string, score: number, rank: number): Standing => ({ playerId: nickname, nickname, score, rank });

describe("Leaderboard", () => {
  test("records completed games only", async () => {
    const board = new Leaderboard(new MemoryStore());
    assert.equal(await board.recordGame("A", 3, [standing("a", 5, 1), standing("b", 0, 2)], "notEnoughPlayers"), false);
    assert.equal(await board.recordGame("A", 3, [standing("a", 5, 1)], "completed"), false, "one player is not a game");
    assert.equal(await board.recordGame("A", 3, [standing("a", 5, 1), standing("b", 0, 2)], "completed"), true);
    assert.equal((await board.top(10)).length, 2);
  });

  test("assigns shared ranks to equal totals", async () => {
    const board = new Leaderboard(new MemoryStore());
    await board.recordGame("A", 1, [standing("a", 500, 1), standing("b", 500, 1), standing("c", 100, 3)], "completed");
    assert.deepEqual((await board.top(10)).map((e) => e.rank), [1, 1, 3]);
  });

  test("a newly recorded game replaces cached results", async () => {
    const board = new Leaderboard(new MemoryStore());
    await board.recordGame("A", 1, [standing("a", 100, 1), standing("b", 0, 2)], "completed");
    assert.equal((await board.top(10))[0]?.totalScore, 100);
    await board.recordGame("A", 1, [standing("a", 300, 1), standing("b", 0, 2)], "completed");
    assert.equal((await board.top(10))[0]?.totalScore, 400);
  });
});
