import { randomInt } from "node:crypto";
import {
  DEFAULT_GAME_SETTINGS,
  MIN_PLAYERS_TO_START,
  levelForRound,
  type ChatMessage,
  type EditableSettings,
  type GameOverReason,
  type GamePhase,
  type GameSecret,
  type GameSettings,
  type GameState,
  type Reaction,
  type ReactionCounts,
  type Standing,
  type TurnEndReason,
  type TurnScore,
} from "@dudl/shared";
import { nextMessageId, systemMessage } from "../chat";
import type { Player } from "../rooms";
import { containsAnswer, isCloseGuess, isCorrectGuess } from "./guess";
import { drawerPoints, guesserPoints } from "./scoring";
import { WORDS, letterPositions, maskWord, maxHints, pickWords } from "./words";

/** Side effects the game needs from the networking layer. */
export interface GameHooks {
  /** State changed because of a timer; it must be broadcast to the room. */
  onStateChanged(): void;
  /** Deliver private information to a single player. */
  onSecret(playerId: string, secret: GameSecret): void;
  /** A new turn started and the canvas must be cleared for everyone. */
  onCanvasCleared(): void;
  /** Post a message to everyone in the room's chat. */
  onChatMessage(message: ChatMessage): void;
  /** The game has ended; used to save results. */
  onGameOver?(standings: readonly Standing[], reason: GameOverReason, rounds: number): void;
}

/** How a chat message should be handled, decided by the game. */
export type GuessOutcome =
  /** Not a guessing phase: deliver to everyone. */
  | { kind: "chat" }
  /** A wrong guess: deliver to everyone. */
  | { kind: "wrong" }
  /** A wrong guess one typo away: deliver to everyone and privately hint the sender. */
  | { kind: "close" }
  /** Correct: the text is hidden; the game has already announced the guess. */
  | { kind: "correct"; points: number }
  /** Contains the answer but is not a clean guess: show only to the sender. */
  | { kind: "hidden" }
  /** Sender already knows the word: deliver only to others who know it. */
  | { kind: "knowsWord" };

/**
 * Server-side state machine for one room's game.
 *
 *   lobby → choosing → drawing → reveal → choosing → … → gameOver → lobby
 *
 * The server is the single source of truth for the phase, drawer, secret word,
 * scores and timers. Methods called in response to a client request do not
 * broadcast state; the caller broadcasts once afterwards. Timer-driven
 * transitions broadcast through `hooks.onStateChanged`.
 */
export class Game {
  private currentSettings: GameSettings;

  private phase: GamePhase = "lobby";
  private round = 0;
  private turnId = 0;
  private drawerId: string | null = null;

  /** Players still to draw in the current round, in order. */
  private queue: string[] = [];
  /** Players who have already had a turn this round, so rejoining cannot earn a second one. */
  private readonly drawnThisRound = new Set<string>();
  private choices: string[] = [];
  private word: string | null = null;
  /** Points earned by each player who guessed this turn, in guess order. */
  private readonly guesses = new Map<string, number>();
  /** Ratings of this turn's drawing, by player. */
  private readonly reactions = new Map<string, Reaction>();
  private lastTurn: { word: string | null; reason: TurnEndReason; scores: TurnScore[] } | null = null;
  private readonly usedWords = new Set<string>();
  private customWords: string[] = [];
  /** Letter positions revealed as hints during the current drawing turn. */
  private readonly revealed = new Set<number>();
  private standings: Standing[] | null = null;
  private gameOverReason: GameOverReason | null = null;

  private deadline: number | null = null;
  private phaseDuration: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly players: Map<string, Player>,
    private readonly hooks: GameHooks,
    settings: Partial<GameSettings> = {},
  ) {
    this.currentSettings = { ...DEFAULT_GAME_SETTINGS, ...settings };
  }

  // Queries

  /** Members who take part in the game. Spectators are in the map too but never draw, guess or score. */
  private participants(): Player[] {
    return [...this.players.values()].filter((p) => p.role === "player");
  }

  get settings(): Readonly<GameSettings> {
    return this.currentSettings;
  }

  get currentPhase(): GamePhase {
    return this.phase;
  }

  get isRunning(): boolean {
    return this.phase === "choosing" || this.phase === "drawing" || this.phase === "reveal";
  }

  /** True only for the drawer, and only while the drawing phase is active. */
  canDraw(playerId: string): boolean {
    return this.phase === "drawing" && this.drawerId === playerId;
  }

  /** Private information a player should have right now, e.g. after reconnecting. */
  secretFor(playerId: string): GameSecret | null {
    if (this.phase === "choosing" && playerId === this.drawerId) {
      return { turnId: this.turnId, kind: "choices", words: [...this.choices] };
    }
    if (this.phase === "drawing" && this.word && (playerId === this.drawerId || this.guesses.has(playerId))) {
      return { turnId: this.turnId, kind: "word", word: this.word };
    }
    return null;
  }

  /** Players currently in the room who know the word: the drawer and correct guessers. */
  playersWhoKnowWord(): string[] {
    if (this.phase !== "drawing" || !this.drawerId) return [];
    return [this.drawerId, ...this.guesses.keys()].filter((id) => this.players.has(id));
  }

  toState(now = Date.now()): GameState {
    const revealing = this.phase === "reveal";
    const showGuesses = this.phase === "drawing" || revealing;
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.settings.rounds,
      turnId: this.turnId,
      drawerId: this.drawerId,
      wordMask: this.phase === "drawing" && this.word ? maskWord(this.word, this.revealed) : null,
      revealedWord: revealing ? (this.lastTurn?.word ?? null) : null,
      turnEndReason: revealing ? (this.lastTurn?.reason ?? null) : null,
      guessedIds: showGuesses ? [...this.guesses.keys()] : [],
      reactions: showGuesses ? this.reactionCounts() : null,
      turnScores: revealing ? (this.lastTurn?.scores ?? null) : null,
      standings: this.phase === "gameOver" ? this.standings : null,
      gameOverReason: this.phase === "gameOver" ? this.gameOverReason : null,
      settings: { ...this.currentSettings },
      customWordCount: this.customWords.length,
      phaseEndsIn: this.deadline === null ? null : Math.max(0, this.deadline - now),
      phaseDuration: this.phaseDuration,
    };
  }

  // Commands (called from client requests)

  /** Starts a new game. Returns an error message, or null on success. */
  start(): string | null {
    if (this.isRunning) return "A game is already in progress.";
    if (this.participants().length < MIN_PLAYERS_TO_START) {
      return `At least ${MIN_PLAYERS_TO_START} players are needed to start.`;
    }
    if (this.currentSettings.wordSource === "custom" && this.customWords.length < this.currentSettings.wordChoices) {
      return `Add at least ${this.currentSettings.wordChoices} custom words, or choose another word source.`;
    }

    for (const player of this.players.values()) player.score = 0;
    this.usedWords.clear();
    this.standings = null;
    this.gameOverReason = null;
    this.round = 0;
    this.startNextRound();
    return null;
  }

  /** Replaces the host's custom word list. Not allowed while a game is running. */
  setCustomWords(words: readonly string[]): boolean {
    if (this.isRunning) return false;
    this.customWords = [...words];
    return true;
  }

  /** Changes settings for the next game. Not allowed while a game is running. */
  updateSettings(changes: Partial<EditableSettings>): boolean {
    if (this.isRunning) return false;
    this.currentSettings = { ...this.currentSettings, ...changes };
    return true;
  }

  /** The drawer picks one of the offered words. Returns false if the request is not valid now. */
  chooseWord(playerId: string, index: number): boolean {
    if (this.phase !== "choosing" || playerId !== this.drawerId) return false;
    const word = this.choices[index];
    if (word === undefined) return false;
    this.beginDrawing(word);
    return true;
  }

  /**
   * Classifies a chat message. During the drawing phase a guesser's message is
   * checked against the word; a correct guess scores points and may end the turn.
   */
  submitGuess(playerId: string, text: string): GuessOutcome {
    if (this.phase !== "drawing" || !this.word || !this.drawerId) return { kind: "chat" };
    // Spectators cannot score; a message that would give the answer away stays with its sender.
    if (this.players.get(playerId)?.role === "spectator") {
      return containsAnswer(text, this.word) ? { kind: "hidden" } : { kind: "chat" };
    }
    if (playerId === this.drawerId || this.guesses.has(playerId)) return { kind: "knowsWord" };

    if (isCorrectGuess(text, this.word)) {
      const timeLeft = (this.deadline ?? Date.now()) - Date.now();
      const points = guesserPoints(timeLeft, this.settings.drawTimeSec * 1000);
      this.guesses.set(playerId, points);
      const player = this.players.get(playerId);
      if (player) {
        player.score += points;
        this.hooks.onChatMessage({ id: nextMessageId(), kind: "correct", playerId, nickname: player.nickname });
      }
      // The guesser now knows the word, so it can be shown to them in full.
      this.hooks.onSecret(playerId, { turnId: this.turnId, kind: "word", word: this.word });
      if (this.everyoneGuessed()) this.endTurn("allGuessed");
      return { kind: "correct", points };
    }
    if (containsAnswer(text, this.word)) return { kind: "hidden" };
    if (isCloseGuess(text, this.word)) return { kind: "close" };
    return { kind: "wrong" };
  }

  /**
   * Rates the current drawing. Anyone in the room except the drawer can rate,
   * while it is being drawn or on the reveal; null takes the rating back.
   * Returns true if anything changed.
   */
  react(playerId: string, reaction: Reaction | null): boolean {
    if (this.phase !== "drawing" && this.phase !== "reveal") return false;
    if (playerId === this.drawerId || !this.players.has(playerId)) return false;
    if ((this.reactions.get(playerId) ?? null) === reaction) return false;
    if (reaction === null) this.reactions.delete(playerId);
    else this.reactions.set(playerId, reaction);
    return true;
  }

  returnToLobby(): boolean {
    if (this.phase !== "gameOver") return false;
    this.clearTimer();
    this.phase = "lobby";
    this.round = 0;
    this.lastTurn = null;
    this.standings = null;
    this.gameOverReason = null;
    for (const player of this.players.values()) player.score = 0;
    return true;
  }

  /** A player joined, or a spectator started playing. */
  playerJoined(playerId: string): void {
    // Late joiners still get a turn in the current round, unless they already had one.
    if (!this.isRunning || this.drawnThisRound.has(playerId) || this.queue.includes(playerId)) return;
    this.queue.push(playerId);
  }

  /**
   * A player lost their connection but keeps their seat for now. A drawer's
   * turn ends immediately (the turn moves on, as when the drawer leaves).
   */
  playerDisconnected(playerId: string): void {
    if (!this.isRunning) return;
    if (playerId === this.drawerId && (this.phase === "choosing" || this.phase === "drawing")) {
      this.endTurn("drawerLeft");
      return;
    }
    if (this.phase === "drawing" && this.everyoneGuessed()) this.endTurn("allGuessed");
  }

  /**
   * A player left the room or became a spectator. Must be called after the
   * player has been removed from the map or their role has changed.
   */
  playerLeft(playerId: string): void {
    this.queue = this.queue.filter((id) => id !== playerId);
    if (!this.players.has(playerId)) this.reactions.delete(playerId);
    if (!this.isRunning) return;

    if (this.participants().length < MIN_PLAYERS_TO_START) {
      this.endGame("notEnoughPlayers");
      return;
    }
    if (playerId === this.drawerId && (this.phase === "choosing" || this.phase === "drawing")) {
      this.endTurn("drawerLeft");
      return;
    }
    // The last guesser who had not guessed yet may have left.
    if (this.phase === "drawing" && this.everyoneGuessed()) this.endTurn("allGuessed");
  }

  /** Ends the current turn, awards the drawer's points and reveals the word. */
  endTurn(reason: TurnEndReason): void {
    if (this.phase !== "choosing" && this.phase !== "drawing") return;

    const word = this.word;
    const drawer = this.drawerId ? this.players.get(this.drawerId) : undefined;
    const participants = this.participants();
    // Only guessers still playing count, so someone who guessed and then left cannot skew the ratio.
    const guessers = participants.filter((p) => p.id !== this.drawerId);
    const correct = guessers.filter((p) => this.guesses.has(p.id)).length;
    const drawerScore = drawer ? drawerPoints(correct, guessers.length) : 0;
    if (drawer) drawer.score += drawerScore;

    const scores: TurnScore[] = participants
      .map((p) => ({
        playerId: p.id,
        nickname: p.nickname,
        points: p.id === this.drawerId ? drawerScore : (this.guesses.get(p.id) ?? 0),
      }))
      .sort((a, b) => b.points - a.points);

    this.lastTurn = { word, reason, scores };
    this.word = null;
    this.choices = [];
    if (word) this.hooks.onChatMessage(systemMessage(`The word was "${word}".`));
    this.setPhase("reveal", this.settings.revealTimeSec, () => this.startNextTurn());
  }

  /** Stops all timers. Call when the room is deleted. */
  dispose(): void {
    this.clearTimer();
  }

  // Transitions

  private startNextRound(): void {
    this.round += 1;
    if (this.round > this.settings.rounds) {
      this.endGame("completed");
      return;
    }
    this.queue = this.participants().map((p) => p.id);
    this.drawnThisRound.clear();
    this.hooks.onChatMessage(systemMessage(`Round ${this.round} of ${this.settings.rounds}.`));
    this.startNextTurn();
  }

  private startNextTurn(): void {
    // Skip players who have left, are disconnected or are now spectating.
    const canDraw = (id: string) => {
      const player = this.players.get(id);
      return player?.connected === true && player.role === "player";
    };
    let next = this.queue.shift();
    while (next !== undefined && !canDraw(next)) next = this.queue.shift();
    if (next === undefined) {
      this.startNextRound();
      return;
    }

    this.turnId += 1;
    this.drawerId = next;
    this.drawnThisRound.add(next);
    this.word = null;
    this.lastTurn = null;
    this.guesses.clear();
    this.reactions.clear();
    this.choices = this.dealChoices();

    this.setPhase("choosing", this.settings.chooseTimeSec, () => {
      // Drawer did not choose in time: pick one of the offered words for them.
      this.beginDrawing(this.choices[randomInt(this.choices.length)]!);
    });
    this.hooks.onCanvasCleared();
    this.hooks.onSecret(next, { turnId: this.turnId, kind: "choices", words: [...this.choices] });
  }

  private beginDrawing(word: string): void {
    this.word = word;
    this.usedWords.add(word);
    this.choices = [];
    this.setPhase("drawing", this.settings.drawTimeSec, () => this.endTurn("timeUp"));
    this.revealed.clear();
    this.scheduleHints(word);
    if (!this.drawerId) return;
    this.hooks.onSecret(this.drawerId, { turnId: this.turnId, kind: "word", word });
    const drawer = this.players.get(this.drawerId);
    if (drawer) this.hooks.onChatMessage(systemMessage(`${drawer.nickname} is drawing now.`));
  }

  private endGame(reason: GameOverReason): void {
    this.clearTimer();
    this.phase = "gameOver";
    this.gameOverReason = reason;
    this.standings = rankPlayers(this.participants());
    this.drawerId = null;
    this.word = null;
    this.choices = [];
    this.queue = [];
    this.drawnThisRound.clear();
    this.lastTurn = null;
    this.guesses.clear();
    this.hooks.onChatMessage(systemMessage(gameOverMessage(this.standings, reason), "success"));
    this.hooks.onGameOver?.(this.standings, reason, this.settings.rounds);
  }

  /** The words offered to the drawer: built-in words of this round's level, plus any custom words. */
  private dealChoices(): string[] {
    const { wordSource, difficulty, wordChoices, rounds } = this.currentSettings;
    const custom = wordSource === "default" ? [] : this.customWords;
    if (wordSource === "custom" && custom.length > 0) return pickWords(wordChoices, this.usedWords, custom);
    const builtIn = WORDS[levelForRound(difficulty, this.round, rounds)];
    return pickWords(wordChoices, this.usedWords, [...custom, ...builtIn]);
  }

  /**
   * Reveals hint letters at evenly spaced moments of the drawing phase.
   * With 2 hints in 80 s, letters appear after about 27 s and 53 s.
   */
  private scheduleHints(word: string): void {
    const count = Math.min(this.currentSettings.hints, maxHints(word));
    if (count <= 0) return;
    const interval = (this.currentSettings.drawTimeSec * 1000) / (count + 1);
    let given = 0;

    const scheduleNext = () => {
      this.hintTimer = setTimeout(() => {
        this.hintTimer = null;
        try {
          if (this.phase !== "drawing" || this.word !== word) return;
          const hidden = letterPositions(word).filter((i) => !this.revealed.has(i));
          const pick = hidden[randomInt(hidden.length)];
          if (pick === undefined) return;
          this.revealed.add(pick);
          given += 1;
          this.hooks.onStateChanged();
          if (given < count) scheduleNext();
        } catch (err) {
          console.error("[game] hint error:", err);
        }
      }, interval);
    };
    scheduleNext();
  }

  private reactionCounts(): ReactionCounts {
    let likes = 0;
    for (const reaction of this.reactions.values()) if (reaction === "like") likes++;
    return { likes, dislikes: this.reactions.size - likes };
  }

  /** True when every connected guesser has guessed. Disconnected players are not waited for. */
  private everyoneGuessed(): boolean {
    const guessers = this.participants().filter((p) => p.id !== this.drawerId && p.connected);
    return guessers.length > 0 && guessers.every((p) => this.guesses.has(p.id));
  }

  // Timer

  /** Enters a phase that lasts `seconds`, then runs `onTimeout` and broadcasts. */
  private setPhase(phase: GamePhase, seconds: number, onTimeout: () => void): void {
    this.clearTimer();
    const ms = seconds * 1000;
    this.phase = phase;
    this.phaseDuration = ms;
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        onTimeout();
        this.hooks.onStateChanged();
      } catch (err) {
        console.error("[game] timer error:", err);
      }
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.timer = null;
    this.hintTimer = null;
    this.deadline = null;
    this.phaseDuration = null;
  }
}

/** Sorts players by score and assigns competition ranks: tied scores share a rank (1, 1, 3). */
export function rankPlayers(players: readonly Player[]): Standing[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let rank = 0;
  return sorted.map((player, index) => {
    // A new rank starts only when the score drops; equal scores keep the previous rank.
    if (index === 0 || player.score !== sorted[index - 1]!.score) rank = index + 1;
    return { playerId: player.id, nickname: player.nickname, score: player.score, rank };
  });
}

function gameOverMessage(standings: Standing[], reason: GameOverReason): string {
  if (reason === "notEnoughPlayers") return "Not enough players to continue. Game over!";
  const winners = standings.filter((s) => s.rank === 1);
  if (winners.length === 0) return "Game over!";
  if (winners.length === 1) return `Game over! ${winners[0]!.nickname} wins with ${winners[0]!.score} points.`;
  return `Game over! It's a tie between ${winners.map((w) => w.nickname).join(" and ")}.`;
}
