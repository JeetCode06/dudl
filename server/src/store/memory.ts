import { nicknameKey, type GameRecord, type GameStore, type LeaderboardRow } from "./types";

/** Keeps games in memory only. Used in tests, and when no database is available. */
export class MemoryStore implements GameStore {
  readonly kind = "memory";
  private readonly games: GameRecord[] = [];

  async init(): Promise<void> {}

  async recordGame(game: GameRecord): Promise<void> {
    this.games.push(structuredClone(game));
  }

  async topPlayers(limit: number): Promise<LeaderboardRow[]> {
    const totals = new Map<string, LeaderboardRow>();
    for (const game of this.games) {
      for (const r of game.results) {
        const key = nicknameKey(r.nickname);
        const row = totals.get(key) ?? { nickname: r.nickname, gamesPlayed: 0, wins: 0, totalScore: 0, bestScore: 0 };
        row.nickname = r.nickname; // latest spelling
        row.gamesPlayed += 1;
        row.wins += r.rank === 1 ? 1 : 0;
        row.totalScore += r.score;
        row.bestScore = Math.max(row.bestScore, r.score);
        totals.set(key, row);
      }
    }
    return [...totals.entries()]
      .sort(
        ([ka, a], [kb, b]) =>
          b.totalScore - a.totalScore || b.wins - a.wins || a.gamesPlayed - b.gamesPlayed || ka.localeCompare(kb),
      )
      .slice(0, limit)
      .map(([, row]) => row);
  }

  async close(): Promise<void> {}
}
