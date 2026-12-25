export type GamePhase = "lobby" | "choosing" | "drawing" | "reveal" | "gameOver";

export type TurnEndReason = "timeUp" | "drawerLeft" | "allGuessed";

/** "default": built-in list; "custom": host's words only; "mixed": both. */
export type WordSource = "default" | "mixed" | "custom";

/** How hard built-in words are to draw and guess. */
export type WordLevel = "easy" | "medium" | "hard";

export interface GameSettings {
  rounds: number;
  drawTimeSec: number;
  chooseTimeSec: number;
  revealTimeSec: number;
  wordChoices: number;
  /** Letters revealed to guessers during each drawing turn. */
  hints: number;
  wordSource: WordSource;
  /** Level of built-in words in the first round; they get harder each round after that. */
  difficulty: WordLevel;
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
  difficulty: "easy",
  isPublic: false,
};

export const MIN_PLAYERS_TO_START = 2;

/** Values the host may choose in the lobby. */
export const ROUND_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10] as const;
export const DRAW_TIME_OPTIONS = [30, 45, 60, 80, 100, 120, 150, 180] as const;
export const HINT_OPTIONS = [0, 1, 2, 3] as const;
export const WORD_SOURCES: readonly WordSource[] = ["default", "mixed", "custom"];
export const WORD_LEVELS: readonly WordLevel[] = ["easy", "medium", "hard"];

/**
 * The word level for a round. Words start at the chosen level and climb
 * evenly so that the last rounds are hard: starting easy, 3 rounds go
 * easy, medium, hard and 5 rounds go easy, easy, medium, medium, hard.
 */
export function levelForRound(start: WordLevel, round: number, totalRounds: number): WordLevel {
  // An unknown level (e.g. from an older server during a deploy) counts as easy.
  const first = Math.max(WORD_LEVELS.indexOf(start), 0);
  const steps = WORD_LEVELS.length - first;
  const index = first + Math.floor(((Math.max(round, 1) - 1) * steps) / Math.max(totalRounds, 1));
  return WORD_LEVELS[Math.min(index, WORD_LEVELS.length - 1)]!;
}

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
  /** Ratings of the current drawing (drawing and reveal phases only). */
  reactions: ReactionCounts | null;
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

/** A rating of the current drawing. */
export type Reaction = "like" | "dislike";

export interface ReactionCounts {
  likes: number;
  dislikes: number;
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
  | { turnId: number; kind: "choices"; words: string[] }
  | { turnId: number; kind: "word"; word: string };
