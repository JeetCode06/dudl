import type { LeaderboardEntry } from "@dudl/shared";

/** A finished game as it is saved. */
export interface GameRecord {
  roomCode: string;
  rounds: number;
  finishedAt: Date;
  results: { nickname: string; score: number; rank: number }[];
}

/** Leaderboard rows before ranks are assigned. */
export type LeaderboardRow = Omit<LeaderboardEntry, "rank">;

/**
 * Persistent storage for finished games. Implementations: PostgreSQL
 * (production), SQLite (local development) and in-memory (fallback).
 */
export interface GameStore {
  readonly kind: "postgres" | "sqlite" | "memory";
  /** Creates tables if needed. */
  init(): Promise<void>;
  recordGame(game: GameRecord): Promise<void>;
  /** Highest total score first. */
  topPlayers(limit: number): Promise<LeaderboardRow[]>;
  close(): Promise<void>;
}

/** Nicknames are grouped case-insensitively, so "Sam" and "sam" share a row. */
export function nicknameKey(nickname: string): string {
  return nickname.toLowerCase();
}
