import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import {
  DEFAULT_GAME_SETTINGS,
  WORD_LEVELS,
  levelForRound,
  parseWordList,
  type ChatMessage,
  type GameSecret,
  type WordLevel,
} from "@dudl/shared";
import type { Player } from "../rooms";
import { Game, rankPlayers } from "./game";
import { DEFAULT_WORDS, WORDS, maskWord, maxHints, pickWords } from "./words";

const { chooseTimeSec, drawTimeSec, revealTimeSec, rounds } = DEFAULT_GAME_SETTINGS;
const SEC = 1000;

function player(id: string, role: Player["role"] = "player"): Player {
  return {
    id,
    socketId: `socket-${id}`,
    nickname: id,
    role,
    score: 0,
    joinedAt: 0,
    token: `token-${id}`,
    connected: true,
    graceTimer: null,
  };
}

function setup(ids: string[] = ["alice", "bob"]) {
  const players = new Map(ids.map((id) => [id, player(id)]));
  const secrets: { playerId: string; secret: GameSecret }[] = [];
  const messages: ChatMessage[] = [];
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
    onChatMessage(message: ChatMessage) {
      messages.push(message);
    },
  };
  const game = new Game(players, hooks);
  return { game, players, secrets, messages, hooks };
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

/** Starts a game, lets alice choose, and returns the secret word. */
function startDrawing(ids?: string[]) {
  const ctx = setup(ids);
  ctx.game.start();
  ctx.game.chooseWord("alice", 0);
  const secret = lastSecret(ctx.secrets).secret;
  assert.equal(secret.kind, "word");
  return { ...ctx, word: secret.kind === "word" ? secret.word : "" };
}

describe("Guessing", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  test("chat outside the drawing phase is ordinary chat", () => {
    const { game } = setup();
    assert.deepEqual(game.submitGuess("bob", "hello"), { kind: "chat" });
    game.start();
    assert.deepEqual(game.submitGuess("bob", "hello"), { kind: "chat" }, "choosing phase");
  });

  test("a correct guess scores by time left and is announced", () => {
    const { game, players, word, messages } = startDrawing(["alice", "bob", "cara"]);
    const outcome = game.submitGuess("bob", word.toUpperCase());
    assert.deepEqual(outcome, { kind: "correct", points: 500 }, "instant guess gets the maximum");
    assert.equal(players.get("bob")!.score, 500);
    assert.deepEqual(game.toState().guessedIds, ["bob"]);
    assert.ok(messages.some((m) => m.kind === "correct" && m.playerId === "bob"));
    assert.equal(game.toState().phase, "drawing", "cara has not guessed yet");

    mock.timers.tick((drawTimeSec / 2) * SEC);
    const late = game.submitGuess("cara", word);
    assert.deepEqual(late, { kind: "correct", points: 300 }, "half the time left gives 300");
  });

  test("the turn ends early once everyone has guessed, and the drawer scores", () => {
    const { game, players, word, messages } = startDrawing(["alice", "bob", "cara"]);
    game.submitGuess("bob", word);
    game.submitGuess("cara", word);
    const state = game.toState();
    assert.equal(state.phase, "reveal");
    assert.equal(state.turnEndReason, "allGuessed");
    assert.equal(players.get("alice")!.score, 300, "drawer gets the full 300 when everyone guessed");
    assert.deepEqual(
      state.turnScores?.map((s) => [s.playerId, s.points]),
      [["bob", 500], ["cara", 500], ["alice", 300]],
    );
    const kinds = messages.map((m) => (m.kind === "system" ? m.text : m.kind));
    assert.ok(kinds.indexOf("correct") < kinds.findIndex((t) => t.startsWith("The word was")), "guess announced before reveal");
  });

  test("the drawer gets a share of points when only some guessed", () => {
    const { game, players, word } = startDrawing(["alice", "bob", "cara", "dev"]);
    game.submitGuess("bob", word);
    mock.timers.tick(drawTimeSec * SEC);
    assert.equal(players.get("alice")!.score, 100, "1 of 3 guessers → 300 / 3");
  });

  test("the drawer gets nothing if nobody guessed", () => {
    const { players } = startDrawing();
    mock.timers.tick(drawTimeSec * SEC);
    assert.equal(players.get("alice")!.score, 0);
  });

  test("players who know the word cannot guess again; their chat is restricted", () => {
    const { game, word } = startDrawing(["alice", "bob", "cara"]);
    assert.deepEqual(game.submitGuess("alice", word), { kind: "knowsWord" }, "drawer");
    game.submitGuess("bob", word);
    assert.deepEqual(game.submitGuess("bob", word), { kind: "knowsWord" }, "already guessed");
    assert.deepEqual(game.playersWhoKnowWord(), ["alice", "bob"]);
  });

  test("messages containing the answer are hidden", () => {
    const { game, word } = startDrawing();
    assert.deepEqual(game.submitGuess("bob", `is it ${word}?`), { kind: "hidden" });
    assert.equal(game.toState().guessedIds.length, 0);
  });

  test("near misses are reported as close", () => {
    const { game, word } = startDrawing();
    if (word.replace(/[^a-z]/g, "").length < 4) return; // close hints only apply to 4+ letters
    const typo = word.slice(0, -1) + (word.endsWith("z") ? "y" : "z");
    assert.deepEqual(game.submitGuess("bob", typo), { kind: "close" });
    assert.deepEqual(game.submitGuess("bob", "qqqqqqqq"), { kind: "wrong" });
  });

  test("a guesser leaving can end the turn if everyone else already guessed", () => {
    const { game, players, word } = startDrawing(["alice", "bob", "cara"]);
    game.submitGuess("bob", word);
    players.delete("cara");
    game.playerLeft("cara");
    assert.equal(game.toState().turnEndReason, "allGuessed");
  });

  test("guesses are cleared for the next turn", () => {
    const { game, word } = startDrawing();
    game.submitGuess("bob", word);
    mock.timers.tick(revealTimeSec * SEC);
    assert.deepEqual(game.toState().guessedIds, []);
    assert.equal(game.toState().drawerId, "bob");
  });
});

describe("Settings and game over", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  test("settings can be changed in the lobby but not during a game", () => {
    const { game } = setup();
    assert.equal(game.updateSettings({ rounds: 1, drawTimeSec: 30 }), true);
    assert.deepEqual([game.toState().settings.rounds, game.toState().totalRounds], [1, 1]);
    game.start();
    assert.equal(game.updateSettings({ rounds: 5 }), false);
    assert.equal(game.settings.rounds, 1);
  });

  test("the chosen draw time is used for the drawing phase and scoring", () => {
    const { game, secrets } = setup();
    game.updateSettings({ drawTimeSec: 30 });
    game.start();
    game.chooseWord("alice", 0);
    assert.equal(game.toState().phaseDuration, 30 * SEC);
    mock.timers.tick(15 * SEC);
    const secret = lastSecret(secrets).secret;
    const outcome = game.submitGuess("bob", secret.kind === "word" ? secret.word : "");
    assert.deepEqual(outcome, { kind: "correct", points: 300 }, "half of 30 s left");
  });

  test("a one-round game ends with ranked standings and a winner announcement", () => {
    const { game, players, secrets, messages } = setup(["alice", "bob", "cara"]);
    game.updateSettings({ rounds: 1 });
    game.start();

    // alice draws, bob guesses instantly
    game.chooseWord("alice", 0);
    let secret = lastSecret(secrets).secret;
    game.submitGuess("bob", secret.kind === "word" ? secret.word : "");
    mock.timers.tick(drawTimeSec * SEC);
    mock.timers.tick(revealTimeSec * SEC);
    // bob and cara draw; nobody guesses
    for (let i = 0; i < 2; i++) runFullTurn();

    const state = game.toState();
    assert.equal(state.phase, "gameOver");
    assert.equal(state.gameOverReason, "completed");
    assert.equal(players.get("bob")!.score, 500);
    assert.deepEqual(
      state.standings?.map((s) => [s.playerId, s.rank]),
      [["bob", 1], ["alice", 2], ["cara", 3]],
    );
    const last = messages.at(-1);
    assert.equal(last?.kind === "system" && last.text, "Game over! bob wins with 500 points.");
  });

  test("tied scores share a rank", () => {
    const ranked = rankPlayers([
      { ...player("a"), score: 300 },
      { ...player("b"), score: 500 },
      { ...player("c"), score: 300 },
      { ...player("d"), score: 100 },
    ]);
    assert.deepEqual(
      ranked.map((s) => [s.playerId, s.rank]),
      [["b", 1], ["a", 2], ["c", 2], ["d", 4]],
    );
  });

  test("a tie for first place is announced as a tie", () => {
    const { game, messages } = setup();
    game.updateSettings({ rounds: 1 });
    game.start();
    runFullTurn();
    runFullTurn();
    const last = messages.at(-1);
    assert.equal(last?.kind === "system" && last.text, "Game over! It's a tie between alice and bob.");
  });

  test("running out of players ends the game with a reason and standings", () => {
    const { game, players } = setup();
    game.start();
    players.delete("bob");
    game.playerLeft("bob");
    const state = game.toState();
    assert.equal(state.gameOverReason, "notEnoughPlayers");
    assert.deepEqual(state.standings?.map((s) => s.playerId), ["alice"]);
  });

  test("play again starts a fresh game straight from game over", () => {
    const { game, players } = setup();
    game.updateSettings({ rounds: 1 });
    game.start();
    players.get("alice")!.score = 700;
    runFullTurn();
    runFullTurn();
    assert.equal(game.toState().phase, "gameOver");

    assert.equal(game.start(), null);
    const state = game.toState();
    assert.equal(state.phase, "choosing");
    assert.equal(state.round, 1);
    assert.equal(state.standings, null);
    assert.equal(players.get("alice")!.score, 0);
  });

  test("returning to the lobby clears scores and results", () => {
    const { game, players } = setup();
    game.updateSettings({ rounds: 1 });
    game.start();
    players.get("bob")!.score = 400;
    runFullTurn();
    runFullTurn();
    assert.equal(game.returnToLobby(), true);
    const state = game.toState();
    assert.equal(state.phase, "lobby");
    assert.equal(state.standings, null);
    assert.equal(players.get("bob")!.score, 0);
  });
});

describe("Hints and custom words", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  /** Starts a game with the given custom words as the only source and returns the drawn word. */
  function customGame(words: string[], hints: number) {
    const ctx = setup();
    ctx.game.setCustomWords(words);
    ctx.game.updateSettings({ wordSource: "custom", hints });
    assert.equal(ctx.game.start(), null);
    ctx.game.chooseWord("alice", 0);
    const secret = lastSecret(ctx.secrets).secret;
    return { ...ctx, word: secret.kind === "word" ? secret.word : "" };
  }

  test("hints reveal letters at evenly spaced times", () => {
    const { game, hooks } = customGame(["elephant", "crocodile", "kangaroo"], 2);
    const hidden = () => (game.toState().wordMask ?? "").split("").filter((c) => c === "_").length;
    const start = hidden();
    const step = (drawTimeSec * SEC) / 3;

    mock.timers.tick(step - 10);
    assert.equal(hidden(), start, "no hint before the first third");
    mock.timers.tick(10);
    assert.equal(hidden(), start - 1, "first hint");
    mock.timers.tick(step);
    assert.equal(hidden(), start - 2, "second hint");
    assert.equal(hooks.stateChanges, 2, "each hint is broadcast");
  });

  test("hint letters match the word", () => {
    const { game, word } = customGame(["elephant", "crocodile", "kangaroo"], 3);
    mock.timers.tick(drawTimeSec * SEC - 1);
    const mask = game.toState().wordMask ?? "";
    [...mask].forEach((char, i) => {
      if (char !== "_") assert.equal(char, word[i]);
    });
  });

  test("no hints when the setting is 0", () => {
    const { game } = customGame(["elephant", "crocodile", "kangaroo"], 0);
    mock.timers.tick(drawTimeSec * SEC - 1);
    assert.ok(!/[a-z]/.test(game.toState().wordMask ?? ""));
  });

  test("short words get fewer hints so most letters stay hidden", () => {
    assert.equal(maxHints("cat"), 1);
    assert.equal(maxHints("ox"), 0);
    assert.equal(maxHints("ice cream"), 3);
    const { game } = customGame(["cat", "dog", "pig"], 3);
    mock.timers.tick(drawTimeSec * SEC - 1);
    const shown = (game.toState().wordMask ?? "").replace(/_/g, "").length;
    assert.equal(shown, 1);
  });

  test("hints stop when the turn ends", () => {
    const { game, word, hooks } = customGame(["elephant", "crocodile", "kangaroo"], 3);
    game.submitGuess("bob", word); // everyone guessed → reveal
    const changes = hooks.stateChanges;
    mock.timers.tick(revealTimeSec * SEC - 1);
    assert.equal(hooks.stateChanges, changes, "no hint broadcasts after the turn ended");
  });

  test("custom-only games draw from the custom list", () => {
    const { secrets } = customGame(["teapot", "rocket", "volcano"], 0);
    const choices = secrets.find((s) => s.secret.kind === "choices")?.secret;
    assert.deepEqual(choices?.kind === "choices" && [...choices.words].sort(), ["rocket", "teapot", "volcano"]);
  });

  test("custom-only needs enough custom words to start", () => {
    const { game } = setup();
    game.updateSettings({ wordSource: "custom" });
    assert.match(game.start() ?? "", /at least 3 custom words/);
    game.setCustomWords(["a", "b", "c"]);
    assert.equal(game.start(), null);
  });

  test("custom words cannot change during a game, and their count is public", () => {
    const { game } = setup();
    game.setCustomWords(["teapot", "rocket", "volcano"]);
    assert.equal(game.toState().customWordCount, 3);
    game.start();
    assert.equal(game.setCustomWords([]), false);
  });

  test("masks show revealed positions only", () => {
    assert.equal(maskWord("ice cream", new Set([0, 6])), "i__ __e__");
  });
});

describe("Secrets for guessers and reconnects", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  test("a correct guesser is sent the word privately", () => {
    const { game, secrets, word } = startDrawing(["alice", "bob", "cara"]);
    game.submitGuess("bob", word);
    const last = lastSecret(secrets);
    assert.equal(last.playerId, "bob");
    assert.deepEqual(last.secret, { turnId: 1, kind: "word", word });
    assert.ok(!secrets.some((s) => s.playerId === "cara"));
  });

  test("secretFor gives drawers and guessers what they need after reconnecting, and nobody else", () => {
    const { game, word } = startDrawing(["alice", "bob", "cara"]);
    assert.equal(game.secretFor("alice")?.kind, "word");
    assert.equal(game.secretFor("bob"), null, "has not guessed");
    game.submitGuess("bob", word);
    assert.deepEqual(game.secretFor("bob"), { turnId: 1, kind: "word", word });
    assert.equal(game.secretFor("cara"), null);
  });

  test("secretFor returns the word choices to a drawer who is still choosing", () => {
    const { game } = setup();
    game.start();
    assert.equal(game.secretFor("alice")?.kind, "choices");
    assert.equal(game.secretFor("bob"), null);
  });
});

describe("Disconnected players", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  test("a drawer who disconnects ends the turn but keeps their seat", () => {
    const { game, players } = startDrawing(["alice", "bob", "cara"]);
    players.get("alice")!.connected = false;
    game.playerDisconnected("alice");
    assert.equal(game.toState().turnEndReason, "drawerLeft");
    assert.ok(players.has("alice"));
  });

  test("the turn does not wait for a disconnected guesser", () => {
    const { game, players, word } = startDrawing(["alice", "bob", "cara"]);
    game.submitGuess("bob", word);
    players.get("cara")!.connected = false;
    game.playerDisconnected("cara");
    assert.equal(game.toState().turnEndReason, "allGuessed");
  });

  test("disconnected players are skipped as drawer, and draw again once back", () => {
    const { game, players } = setup(["alice", "bob", "cara"]);
    game.start();
    players.get("bob")!.connected = false;
    game.playerDisconnected("bob");
    runFullTurn();
    assert.equal(game.toState().drawerId, "cara", "bob skipped while offline");
    players.get("bob")!.connected = true;
    runFullTurn();
    assert.equal(game.toState().round, 2);
    assert.equal(game.toState().drawerId, "alice");
    runFullTurn();
    assert.equal(game.toState().drawerId, "bob", "bob draws again in the next round");
  });
});

describe("Game over hook", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  test("reports the final standings once, with the reason", () => {
    const ctx = setup(["alice", "bob"]);
    const calls: { reason: string; names: string[]; rounds: number }[] = [];
    Object.assign(ctx.hooks, {
      onGameOver(standings: { nickname: string }[], reason: string, rounds: number) {
        calls.push({ reason, names: standings.map((s) => s.nickname), rounds });
      },
    });
    ctx.game.updateSettings({ rounds: 1 });
    ctx.game.start();
    runFullTurn();
    runFullTurn();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.reason, "completed");
    assert.equal(calls[0]!.rounds, 1);
    assert.deepEqual(calls[0]!.names.sort(), ["alice", "bob"]);
  });
});

describe("Spectators", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  function withSpectator(ids: string[] = ["alice", "bob"]) {
    const ctx = setup(ids);
    ctx.players.set("sam", player("sam", "spectator"));
    return ctx;
  }

  test("do not count towards the players needed to start", () => {
    const { game } = withSpectator(["alice"]);
    assert.match(game.start() ?? "", /At least 2 players/);
  });

  test("never draw, and are left out of turn scores and final standings", () => {
    const { game } = withSpectator();
    game.start();
    const drawers = new Set<string | null>();
    for (let turn = 0; turn < rounds * 2; turn++) {
      drawers.add(game.toState().drawerId);
      if (turn === 0) {
        mock.timers.tick(chooseTimeSec * SEC);
        mock.timers.tick(drawTimeSec * SEC);
        assert.ok(!game.toState().turnScores!.some((s) => s.playerId === "sam"));
        mock.timers.tick(revealTimeSec * SEC);
      } else {
        runFullTurn();
      }
    }
    assert.deepEqual([...drawers].sort(), ["alice", "bob"]);
    assert.equal(game.toState().phase, "gameOver");
    assert.deepEqual(game.toState().standings!.map((s) => s.playerId).sort(), ["alice", "bob"]);
  });

  test("cannot guess, and a message containing the answer stays private", () => {
    const { game, players, secrets } = startDrawing(["alice", "bob"]);
    players.set("sam", player("sam", "spectator"));
    const word = lastSecret(secrets).secret;
    assert.equal(word.kind, "word");
    if (word.kind !== "word") return;

    assert.deepEqual(game.submitGuess("sam", word.word), { kind: "hidden" });
    assert.deepEqual(game.submitGuess("sam", `is it ${word.word}?`), { kind: "hidden" });
    assert.deepEqual(game.submitGuess("sam", "nice drawing"), { kind: "chat" });
    assert.equal(players.get("sam")!.score, 0);
    assert.equal(game.secretFor("sam"), null);
    assert.ok(!game.playersWhoKnowWord().includes("sam"));
  });

  test("the turn ends once every player has guessed, without waiting for spectators", () => {
    const { game, players, word } = startDrawing(["alice", "bob"]);
    players.set("sam", player("sam", "spectator"));
    game.submitGuess("bob", word);
    assert.equal(game.toState().turnEndReason, "allGuessed");
  });

  test("a drawer who switches to spectating ends their turn", () => {
    const { game, players } = startDrawing(["alice", "bob", "cara"]);
    players.get("alice")!.role = "spectator";
    game.playerLeft("alice");
    assert.equal(game.toState().phase, "reveal");
    assert.equal(game.toState().turnEndReason, "drawerLeft");
  });

  test("the game ends when switching to spectating leaves fewer than two players", () => {
    const { game, players } = startDrawing(["alice", "bob"]);
    players.get("bob")!.role = "spectator";
    game.playerLeft("bob");
    assert.equal(game.toState().phase, "gameOver");
    assert.equal(game.toState().gameOverReason, "notEnoughPlayers");
  });

  test("a spectator who starts playing mid-round gets a turn in that round", () => {
    const { game, players } = withSpectator();
    game.start();
    players.get("sam")!.role = "player";
    game.playerJoined("sam");
    runFullTurn();
    runFullTurn();
    assert.equal(game.toState().round, 1);
    assert.equal(game.toState().drawerId, "sam");
  });

  test("switching away and back does not earn a second turn in the same round", () => {
    const { game, players } = setup(["alice", "bob", "cara"]);
    game.start();
    assert.equal(game.toState().drawerId, "alice");
    runFullTurn();
    players.get("alice")!.role = "spectator";
    game.playerLeft("alice");
    players.get("alice")!.role = "player";
    game.playerJoined("alice");
    runFullTurn();
    assert.equal(game.toState().drawerId, "cara", "alice is not queued again this round");
    runFullTurn();
    assert.equal(game.toState().round, 2);
    assert.equal(game.toState().drawerId, "alice");
  });

  test("the drawer's share ignores a guesser who left after guessing", () => {
    const { game, players, word } = startDrawing(["alice", "bob", "cara", "dan"]);
    game.submitGuess("bob", word);
    players.delete("bob");
    game.playerLeft("bob");
    mock.timers.tick(drawTimeSec * SEC);
    const alice = game.toState().turnScores!.find((s) => s.playerId === "alice");
    assert.equal(alice?.points, 0, "neither remaining guesser got it");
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

  test("every level has plenty of words that the guess checker can match", () => {
    for (const level of WORD_LEVELS) {
      assert.ok(WORDS[level].length >= 100, `${level} has ${WORDS[level].length} words`);
      for (const word of WORDS[level]) assert.deepEqual(parseWordList(word).words, [word]);
    }
  });
});

describe("word difficulty", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  const levelsFor = (start: WordLevel, rounds: number) =>
    Array.from({ length: rounds }, (_, i) => levelForRound(start, i + 1, rounds));

  test("words climb from the starting level to hard over the rounds", () => {
    assert.deepEqual(levelsFor("easy", 1), ["easy"]);
    assert.deepEqual(levelsFor("easy", 2), ["easy", "medium"]);
    assert.deepEqual(levelsFor("easy", 3), ["easy", "medium", "hard"]);
    assert.deepEqual(levelsFor("easy", 5), ["easy", "easy", "medium", "medium", "hard"]);
    assert.deepEqual(levelsFor("medium", 3), ["medium", "medium", "hard"]);
    assert.deepEqual(levelsFor("hard", 4), ["hard", "hard", "hard", "hard"]);
    assert.equal(levelForRound("any" as WordLevel, 1, 3), "easy", "unknown levels count as easy");
  });

  test("never gets easier from one round to the next", () => {
    for (const start of WORD_LEVELS) {
      for (const rounds of [1, 2, 3, 4, 5, 6, 8, 10]) {
        const order = levelsFor(start, rounds).map((level) => WORD_LEVELS.indexOf(level));
        order.forEach((n, i) => assert.ok(i === 0 || n >= order[i - 1]!, `${start}, ${rounds} rounds`));
        if (rounds >= 3) assert.equal(order.at(-1), 2, `${start}, ${rounds} rounds ends hard`);
      }
    }
  });

  function offered(secrets: { playerId: string; secret: GameSecret }[]): string[] {
    const { secret } = lastSecret(secrets);
    assert.equal(secret.kind, "choices");
    return secret.kind === "choices" ? secret.words : [];
  }

  test("each round offers words of that round's level", () => {
    const { game, secrets } = setup();
    game.updateSettings({ rounds: 3, difficulty: "easy" });
    game.start();
    for (const level of ["easy", "medium", "hard"] as const) {
      for (let turn = 0; turn < 2; turn++) {
        for (const word of offered(secrets)) assert.ok(WORDS[level].includes(word), `${word} should be ${level}`);
        runFullTurn();
      }
    }
    assert.equal(game.toState().phase, "gameOver");
  });

  test("a hard game only offers hard words", () => {
    const { game, secrets } = setup();
    game.updateSettings({ difficulty: "hard" });
    game.start();
    for (const word of offered(secrets)) assert.ok(WORDS.hard.includes(word));
  });

  test("difficulty does not apply to custom-only games", () => {
    const { game, secrets } = setup();
    game.updateSettings({ wordSource: "custom", difficulty: "hard" });
    game.setCustomWords(["kulhad", "cat", "steel tumbler"]);
    game.start();
    assert.deepEqual([...offered(secrets)].sort(), ["cat", "kulhad", "steel tumbler"]);
  });

  test("mixed games combine custom words with built-in words of the round's level", () => {
    const custom = ["kulhad", "steel tumbler", "pressure cooker"];
    for (let i = 0; i < 10; i++) {
      const { game, secrets } = setup();
      game.updateSettings({ wordSource: "mixed", difficulty: "easy" });
      game.setCustomWords(custom);
      game.start();
      for (const word of offered(secrets)) assert.ok(WORDS.easy.includes(word) || custom.includes(word), word);
    }
  });
});

describe("drawing reactions", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  /** Alice draws first; returns the game in the drawing phase. */
  function drawing(ids = ["alice", "bob", "cara"]) {
    const ctx = setup(ids);
    ctx.game.start();
    ctx.game.chooseWord("alice", 0);
    return ctx;
  }

  test("guessers can rate the drawing, and change or take back their rating", () => {
    const { game } = drawing();
    assert.deepEqual(game.toState().reactions, { likes: 0, dislikes: 0 });
    assert.equal(game.react("bob", "like"), true);
    assert.equal(game.react("cara", "dislike"), true);
    assert.deepEqual(game.toState().reactions, { likes: 1, dislikes: 1 });

    assert.equal(game.react("bob", "like"), false, "the same rating twice changes nothing");
    assert.equal(game.react("cara", "like"), true);
    assert.deepEqual(game.toState().reactions, { likes: 2, dislikes: 0 });
    assert.equal(game.react("bob", null), true);
    assert.deepEqual(game.toState().reactions, { likes: 1, dislikes: 0 });
  });

  test("the drawer cannot rate their own drawing", () => {
    const { game } = drawing();
    assert.equal(game.react("alice", "like"), false);
    assert.deepEqual(game.toState().reactions, { likes: 0, dislikes: 0 });
  });

  test("spectators can rate; people not in the room cannot", () => {
    const { game, players } = drawing();
    players.set("sam", player("sam", "spectator"));
    assert.equal(game.react("sam", "like"), true);
    assert.equal(game.react("stranger", "like"), false);
    assert.deepEqual(game.toState().reactions, { likes: 1, dislikes: 0 });
  });

  test("ratings stay open on the reveal and start fresh next turn", () => {
    const { game } = drawing();
    game.react("bob", "like");
    mock.timers.tick(drawTimeSec * SEC);
    assert.equal(game.toState().phase, "reveal");
    assert.deepEqual(game.toState().reactions, { likes: 1, dislikes: 0 });
    assert.equal(game.react("cara", "like"), true);

    mock.timers.tick(revealTimeSec * SEC);
    assert.equal(game.toState().phase, "choosing");
    assert.equal(game.toState().reactions, null, "hidden while the next drawer chooses");
    assert.equal(game.react("bob", "like"), false, "nothing to rate yet");
    game.chooseWord(game.toState().drawerId!, 0);
    assert.deepEqual(game.toState().reactions, { likes: 0, dislikes: 0 });
  });

  test("no ratings in the lobby or before the word is chosen", () => {
    const { game } = setup(["alice", "bob"]);
    assert.equal(game.react("bob", "like"), false);
    assert.equal(game.toState().reactions, null);
    game.start();
    assert.equal(game.react("bob", "like"), false);
  });

  test("a player who leaves takes their rating with them", () => {
    const { game, players } = drawing();
    game.react("bob", "like");
    game.react("cara", "dislike");
    players.delete("cara");
    game.playerLeft("cara");
    assert.deepEqual(game.toState().reactions, { likes: 1, dislikes: 0 });
  });
});
