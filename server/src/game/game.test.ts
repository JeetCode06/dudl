import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { DEFAULT_GAME_SETTINGS, type GameSecret } from "@dudl/shared";
import type { Player } from "../rooms";
import { Game } from "./game";
import { DEFAULT_WORDS, maskWord, pickWords } from "./words";

const { chooseTimeSec, drawTimeSec, revealTimeSec, rounds } = DEFAULT_GAME_SETTINGS;
const SEC = 1000;

function player(id: string): Player {
  return { id, socketId: `socket-${id}`, nickname: id, score: 0, joinedAt: 0 };
}

function setup(ids: string[] = ["alice", "bob"]) {
  const players = new Map(ids.map((id) => [id, player(id)]));
  const secrets: { playerId: string; secret: GameSecret }[] = [];
  const hooks = {
    stateChanges: 0,
    canvasClears: 0,
    onStateChanged() {
      hooks.stateChanges++;
    },
    onSecret(playerId: string, secret: GameSecret) {
      secrets.push({ playerId, secret });
    },
    onCanvasCleared() {
      hooks.canvasClears++;
    },
  };
  const game = new Game(players, hooks);
  return { game, players, secrets, hooks };
}

/**
 * Lets one whole turn run out. Each phase is advanced separately because a
 * timer scheduled during tick() only fires on a later tick().
 */
function runFullTurn(): void {
  mock.timers.tick(chooseTimeSec * SEC);
  mock.timers.tick(drawTimeSec * SEC);
  mock.timers.tick(revealTimeSec * SEC);
}

function lastSecret(secrets: { playerId: string; secret: GameSecret }[]) {
  const entry = secrets.at(-1);
  assert.ok(entry, "expected a secret to have been sent");
  return entry;
}

describe("Game", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  test("needs at least two players to start", () => {
    const { game } = setup(["alice"]);
    assert.match(game.start() ?? "", /At least 2 players/);
    assert.equal(game.toState().phase, "lobby");
  });

  test("starting offers word choices privately to the first player", () => {
    const { game, secrets, hooks } = setup();
    assert.equal(game.start(), null);

    const state = game.toState();
    assert.equal(state.phase, "choosing");
    assert.equal(state.round, 1);
    assert.equal(state.drawerId, "alice");
    assert.equal(hooks.canvasClears, 1);

    const { playerId, secret } = lastSecret(secrets);
    assert.equal(playerId, "alice");
    assert.equal(secret.kind, "choices");
    assert.equal(secret.kind === "choices" && secret.words.length, 3);
  });

  test("cannot start twice", () => {
    const { game } = setup();
    game.start();
    assert.match(game.start() ?? "", /already in progress/);
  });

  test("only the drawer can choose, with a valid index", () => {
    const { game } = setup();
    game.start();
    assert.equal(game.chooseWord("bob", 0), false);
    assert.equal(game.chooseWord("alice", 7), false);
    assert.equal(game.chooseWord("alice", 1), true);
    assert.equal(game.toState().phase, "drawing");
  });

  test("the word is sent only to the drawer and masked in public state", () => {
    const { game, secrets } = setup();
    game.start();
    game.chooseWord("alice", 0);

    const { playerId, secret } = lastSecret(secrets);
    assert.equal(playerId, "alice");
    assert.equal(secret.kind, "word");
    const word = secret.kind === "word" ? secret.word : "";

    const state = game.toState();
    assert.equal(state.wordMask, maskWord(word));
    assert.equal(state.revealedWord, null);
    assert.ok(!JSON.stringify(state).includes(`"${word}"`), "public state must not contain the word");
  });

  test("only the drawer can draw, and only while drawing", () => {
    const { game } = setup();
    game.start();
    assert.equal(game.canDraw("alice"), false, "not while choosing");
    game.chooseWord("alice", 0);
    assert.equal(game.canDraw("alice"), true);
    assert.equal(game.canDraw("bob"), false);
  });

  test("a word is picked automatically if the drawer does not choose in time", () => {
    const { game, secrets, hooks } = setup();
    game.start();
    mock.timers.tick(chooseTimeSec * SEC);
    assert.equal(game.toState().phase, "drawing");
    assert.equal(lastSecret(secrets).secret.kind, "word");
    assert.equal(hooks.stateChanges, 1, "timer transitions broadcast");
  });

  test("time running out reveals the word, then the next player draws", () => {
    const { game, secrets } = setup();
    game.start();
    game.chooseWord("alice", 2);
    const secret = lastSecret(secrets).secret;
    const word = secret.kind === "word" ? secret.word : "";

    mock.timers.tick(drawTimeSec * SEC);
    let state = game.toState();
    assert.equal(state.phase, "reveal");
    assert.equal(state.revealedWord, word);
    assert.equal(state.turnEndReason, "timeUp");

    mock.timers.tick(revealTimeSec * SEC);
    state = game.toState();
    assert.equal(state.phase, "choosing");
    assert.equal(state.drawerId, "bob");
    assert.equal(state.turnId, 2);
  });

  test("the countdown in public state decreases with time", () => {
    const { game } = setup();
    game.start();
    game.chooseWord("alice", 0);
    assert.equal(game.toState().phaseEndsIn, drawTimeSec * SEC);
    mock.timers.tick(30 * SEC);
    assert.equal(game.toState().phaseEndsIn, (drawTimeSec - 30) * SEC);
    assert.equal(game.toState().phaseDuration, drawTimeSec * SEC);
  });

  test("a full game gives every player one turn per round, then ends", () => {
    const { game } = setup(["alice", "bob", "cara"]);
    game.start();
    const drawers: string[] = [];
    for (let turn = 0; turn < rounds * 3; turn++) {
      const state = game.toState();
      assert.equal(state.phase, "choosing");
      drawers.push(state.drawerId ?? "");
      runFullTurn();
    }
    assert.deepEqual(drawers, Array.from({ length: rounds }, () => ["alice", "bob", "cara"]).flat());
    assert.equal(game.toState().phase, "gameOver");
    assert.equal(game.toState().phaseEndsIn, null);
  });

  test("words are not repeated within a game", () => {
    const { game, secrets } = setup(["alice", "bob", "cara"]);
    game.start();
    for (let turn = 0; turn < rounds * 3; turn++) {
      runFullTurn();
    }
    const drawn = secrets.flatMap(({ secret }) => (secret.kind === "word" ? [secret.word] : []));
    assert.equal(new Set(drawn).size, drawn.length);
  });

  test("the drawer leaving ends the turn and play continues", () => {
    const { game, players } = setup(["alice", "bob", "cara"]);
    game.start();
    game.chooseWord("alice", 0);

    players.delete("alice");
    game.playerLeft("alice");
    let state = game.toState();
    assert.equal(state.phase, "reveal");
    assert.equal(state.turnEndReason, "drawerLeft");

    mock.timers.tick(revealTimeSec * SEC);
    state = game.toState();
    assert.equal(state.drawerId, "bob");
  });

  test("a queued player leaving is skipped", () => {
    const { game, players } = setup(["alice", "bob", "cara"]);
    game.start();
    players.delete("bob");
    game.playerLeft("bob");
    runFullTurn();
    assert.equal(game.toState().drawerId, "cara");
  });

  test("the game ends when fewer than two players remain", () => {
    const { game, players } = setup();
    game.start();
    players.delete("bob");
    game.playerLeft("bob");
    assert.equal(game.toState().phase, "gameOver");
  });

  test("a player who joins mid-round gets a turn in that round", () => {
    const { game, players } = setup();
    game.start();
    players.set("dev", player("dev"));
    game.playerJoined("dev");
    const drawers: string[] = [];
    for (let i = 0; i < 3; i++) {
      drawers.push(game.toState().drawerId ?? "");
      runFullTurn();
    }
    assert.deepEqual(drawers, ["alice", "bob", "dev"]);
    assert.equal(game.toState().round, 2);
  });

  test("starting resets scores; host can return to the lobby after game over", () => {
    const { game, players } = setup();
    players.get("alice")!.score = 500;
    game.start();
    assert.equal(players.get("alice")!.score, 0);

    assert.equal(game.returnToLobby(), false, "not while running");
    players.delete("bob");
    game.playerLeft("bob");
    assert.equal(game.returnToLobby(), true);
    assert.equal(game.toState().phase, "lobby");
  });

  test("dispose stops pending timers", () => {
    const { game, hooks } = setup();
    game.start();
    game.dispose();
    mock.timers.tick(10 * 60 * SEC);
    assert.equal(hooks.stateChanges, 0);
    assert.equal(game.toState().phase, "choosing");
  });
});

describe("words", () => {
  test("pickWords returns distinct, unused words", () => {
    const used = new Set(DEFAULT_WORDS.slice(0, DEFAULT_WORDS.length - 3));
    const words = pickWords(3, used);
    assert.equal(new Set(words).size, 3);
    for (const word of words) assert.ok(!used.has(word));
  });

  test("pickWords falls back to the full list when exhausted", () => {
    const words = pickWords(3, new Set(DEFAULT_WORDS));
    assert.equal(words.length, 3);
  });

  test("maskWord hides letters but keeps spaces and hyphens", () => {
    assert.equal(maskWord("ice cream"), "___ _____");
    assert.equal(maskWord("yo-yo"), "__-__");
  });

  test("the word list has no duplicates", () => {
    assert.equal(new Set(DEFAULT_WORDS).size, DEFAULT_WORDS.length);
  });
});
