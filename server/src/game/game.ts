import { randomInt } from "node:crypto";
import {
  DEFAULT_GAME_SETTINGS,
  MIN_PLAYERS_TO_START,
  type GamePhase,
  type GameSecret,
  type GameSettings,
  type GameState,
  type TurnEndReason,
} from "@dudl/shared";
import type { Player } from "../rooms";
import { maskWord, pickWords } from "./words";

/** Side effects the game needs from the networking layer. */
export interface GameHooks {
  /** State changed because of a timer; it must be broadcast to the room. */
  onStateChanged(): void;
  /** Deliver private information to a single player. */
  onSecret(playerId: string, secret: GameSecret): void;
  /** A new turn started and the canvas must be cleared for everyone. */
  onCanvasCleared(): void;
}

/**
 * Server-side state machine for one room's game.
 *
 *   lobby → choosing → drawing → reveal → choosing → … → gameOver → lobby
 *
 * The server is the single source of truth for the phase, drawer, secret word
 * and timers. Methods called in response to a client request do not broadcast;
 * the caller broadcasts once afterwards. Timer-driven transitions broadcast
 * through `hooks.onStateChanged`.
 */
export class Game {
  readonly settings: GameSettings;

  private phase: GamePhase = "lobby";
  private round = 0;
  private turnId = 0;
  private drawerId: string | null = null;

  /** Players still to draw in the current round, in order. */
  private queue: string[] = [];
  private choices: string[] = [];
  private word: string | null = null;
  private lastTurn: { word: string | null; reason: TurnEndReason } | null = null;
  private readonly usedWords = new Set<string>();

  private deadline: number | null = null;
  private phaseDuration: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly players: Map<string, Player>,
    private readonly hooks: GameHooks,
    settings: Partial<GameSettings> = {},
  ) {
    this.settings = { ...DEFAULT_GAME_SETTINGS, ...settings };
  }

  // Queries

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

  toState(now = Date.now()): GameState {
    const revealing = this.phase === "reveal";
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.settings.rounds,
      turnId: this.turnId,
      drawerId: this.drawerId,
      wordMask: this.phase === "drawing" && this.word ? maskWord(this.word) : null,
      revealedWord: revealing ? (this.lastTurn?.word ?? null) : null,
      turnEndReason: revealing ? (this.lastTurn?.reason ?? null) : null,
      phaseEndsIn: this.deadline === null ? null : Math.max(0, this.deadline - now),
      phaseDuration: this.phaseDuration,
    };
  }

  // Commands (called from client requests)

  /** Starts a new game. Returns an error message, or null on success. */
  start(): string | null {
    if (this.isRunning) return "A game is already in progress.";
    if (this.players.size < MIN_PLAYERS_TO_START) {
      return `At least ${MIN_PLAYERS_TO_START} players are needed to start.`;
    }

    for (const player of this.players.values()) player.score = 0;
    this.usedWords.clear();
    this.round = 0;
    this.startNextRound();
    return null;
  }

  /** The drawer picks one of the offered words. Returns false if the request is not valid now. */
  chooseWord(playerId: string, index: number): boolean {
    if (this.phase !== "choosing" || playerId !== this.drawerId) return false;
    const word = this.choices[index];
    if (word === undefined) return false;
    this.beginDrawing(word);
    return true;
  }

  returnToLobby(): boolean {
    if (this.phase !== "gameOver") return false;
    this.clearTimer();
    this.phase = "lobby";
    this.round = 0;
    this.lastTurn = null;
    return true;
  }

  playerJoined(playerId: string): void {
    // Late joiners still get a turn in the current round.
    if (this.isRunning) this.queue.push(playerId);
  }

  /** Must be called after the player has been removed from the players map. */
  playerLeft(playerId: string): void {
    this.queue = this.queue.filter((id) => id !== playerId);
    if (!this.isRunning) return;

    if (this.players.size < MIN_PLAYERS_TO_START) {
      this.endGame();
      return;
    }
    if (playerId === this.drawerId && (this.phase === "choosing" || this.phase === "drawing")) {
      this.endTurn("drawerLeft");
    }
  }

  /** Ends the current turn and reveals the word. */
  endTurn(reason: TurnEndReason): void {
    if (this.phase !== "choosing" && this.phase !== "drawing") return;
    this.lastTurn = { word: this.word, reason };
    this.word = null;
    this.choices = [];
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
      this.endGame();
      return;
    }
    this.queue = [...this.players.keys()];
    this.startNextTurn();
  }

  private startNextTurn(): void {
    let next = this.queue.shift();
    while (next !== undefined && !this.players.has(next)) next = this.queue.shift();
    if (next === undefined) {
      this.startNextRound();
      return;
    }

    this.turnId += 1;
    this.drawerId = next;
    this.word = null;
    this.lastTurn = null;
    this.choices = pickWords(this.settings.wordChoices, this.usedWords);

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
    if (this.drawerId) this.hooks.onSecret(this.drawerId, { turnId: this.turnId, kind: "word", word });
  }

  private endGame(): void {
    this.clearTimer();
    this.phase = "gameOver";
    this.drawerId = null;
    this.word = null;
    this.choices = [];
    this.queue = [];
    this.lastTurn = null;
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
    this.timer = null;
    this.deadline = null;
    this.phaseDuration = null;
  }
}
