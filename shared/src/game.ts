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
  /** Milliseconds left in the current phase at the moment the state was sent. */
  phaseEndsIn: number | null;
  /** Total length of the current phase in milliseconds. */
  phaseDuration: number | null;
}

/** Information sent only to the current drawer. */
export type GameSecret =
  | { turnId: number; kind: "choices"; words: string[] }
  | { turnId: number; kind: "word"; word: string };
