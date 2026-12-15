export type GamePhase = "lobby" | "choosing" | "drawing" | "reveal" | "gameOver";

export type TurnEndReason = "timeUp" | "drawerLeft" | "allGuessed";

export interface GameSettings {
  rounds: number;
  drawTimeSec: number;
  chooseTimeSec: number;
  revealTimeSec: number;
  wordChoices: number;
}

export const DEFAULT_GAME_SETTINGS: Readonly<GameSettings> = {
  rounds: 3,
  drawTimeSec: 80,
  chooseTimeSec: 15,
  revealTimeSec: 5,
  wordChoices: 3,
};

export const MIN_PLAYERS_TO_START = 2;

/** Values the host may choose in the lobby. */
export const ROUND_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10] as const;
export const DRAW_TIME_OPTIONS = [30, 45, 60, 80, 100, 120, 150, 180] as const;

/** Settings the host can change before a game. */
export type EditableSettings = Pick<GameSettings, "rounds" | "drawTimeSec">;

export type GameOverReason = "completed" | "notEnoughPlayers";

/** A player's final position. Tied scores share a rank (1, 1, 3). */
export interface Standing {
  playerId: string;
  nickname: string;
  score: number;
  rank: number;
}

export interface TurnScore {
  playerId: string;
  nickname: string;
  points: number;
}

/** Game information visible to every player. Never contains the secret word while it is being drawn. */
export interface GameState {
  phase: GamePhase;
  /** 1-based round number; 0 before the first round. */
  round: number;
  totalRounds: number;
  /** Increments every turn. Used to match private messages to the current turn. */
  turnId: number;
  drawerId: string | null;
  /** The word with each letter replaced by "_" (spaces and hyphens kept). Set while drawing. */
  wordMask: string | null;
  /** The answer, shown once the turn has ended. */
  revealedWord: string | null;
  turnEndReason: TurnEndReason | null;
  /** Players who have guessed the word this turn, in the order they guessed. */
  guessedIds: string[];
  /** Points earned in the turn that just ended (reveal phase only), highest first. */
  turnScores: TurnScore[] | null;
  /** Final results (game over phase only). */
  standings: Standing[] | null;
  gameOverReason: GameOverReason | null;
  settings: GameSettings;
  /** Milliseconds left in the current phase at the moment the state was sent. */
  phaseEndsIn: number | null;
  /** Total length of the current phase in milliseconds. */
  phaseDuration: number | null;
}

/** Information sent only to the current drawer. */
export type GameSecret =
  | { turnId: number; kind: "choices"; words: string[] }
  | { turnId: number; kind: "word"; word: string };
