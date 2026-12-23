export type GamePhase = "lobby" | "choosing" | "drawing" | "reveal" | "gameOver";

export type TurnEndReason = "timeUp" | "drawerLeft" | "allGuessed";

/** "default": built-in list; "custom": host's words only; "mixed": both. */
export type WordSource = "default" | "mixed" | "custom";

/** How hard the built-in words are. "any" offers the drawer one word of each level. */
export type WordDifficulty = "any" | "easy" | "medium" | "hard";
export type WordLevel = Exclude<WordDifficulty, "any">;

export interface GameSettings {
  rounds: number;
  drawTimeSec: number;
  chooseTimeSec: number;
  revealTimeSec: number;
  wordChoices: number;
  /** Letters revealed to guessers during each drawing turn. */
  hints: number;
  wordSource: WordSource;
  /** Applies to built-in words only. */
  difficulty: WordDifficulty;
  /** Public rooms are listed on the home screen; private rooms can only be joined by code. */
  isPublic: boolean;
}

export const DEFAULT_GAME_SETTINGS: Readonly<GameSettings> = {
  rounds: 3,
  drawTimeSec: 80,
  chooseTimeSec: 15,
  revealTimeSec: 5,
  wordChoices: 3,
  hints: 2,
  wordSource: "default",
  difficulty: "any",
  isPublic: false,
};

export const MIN_PLAYERS_TO_START = 2;

/** Values the host may choose in the lobby. */
export const ROUND_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10] as const;
export const DRAW_TIME_OPTIONS = [30, 45, 60, 80, 100, 120, 150, 180] as const;
export const HINT_OPTIONS = [0, 1, 2, 3] as const;
export const WORD_SOURCES: readonly WordSource[] = ["default", "mixed", "custom"];
export const WORD_DIFFICULTIES: readonly WordDifficulty[] = ["any", "easy", "medium", "hard"];

/** Settings the host can change before a game. */
export type EditableSettings = Pick<
  GameSettings,
  "rounds" | "drawTimeSec" | "hints" | "wordSource" | "difficulty" | "isPublic"
>;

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
  /**
   * The word with each hidden letter replaced by "_" (spaces, hyphens and
   * hint letters shown). Set while drawing.
   */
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
  /** Number of custom words the host has saved. The words themselves are never broadcast. */
  customWordCount: number;
  /** Milliseconds left in the current phase at the moment the state was sent. */
  phaseEndsIn: number | null;
  /** Total length of the current phase in milliseconds. */
  phaseDuration: number | null;
}

/** A public room as listed on the home screen. */
export interface PublicRoomSummary {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  maxSpectators: number;
  phase: GamePhase;
  round: number;
  totalRounds: number;
}

/** Private information: word choices for the drawer, or the word for the drawer and correct guessers. */
export type GameSecret =
  /** `levels[i]` is the difficulty of `words[i]`, or null for a custom word. */
  | { turnId: number; kind: "choices"; words: string[]; levels: (WordLevel | null)[] }
  | { turnId: number; kind: "word"; word: string };
