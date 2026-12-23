import type { GameOverReason, LeaderboardEntry, Standing } from "@dudl/shared";
import type { GameRecord, GameStore } from "./store";

/** Games with fewer finishers than this are not recorded. */
export const MIN_PLAYERS_TO_RECORD = 2;

/**
 * Records finished games and serves the all-time leaderboard. Results are
 * cached until the next game is recorded, so frequent home-screen loads do
 * not each run an aggregate query.
 */
export class Leaderboard {
  private cache = new Map<number, LeaderboardEntry[]>();

  constructor(private readonly store: GameStore) {}

  get storageKind(): GameStore["kind"] {
    return this.store.kind;
  }

  /** Only completed games count: a game abandoned for lack of players is not a result. */
  async recordGame(
    roomCode: string,
    rounds: number,
    standings: readonly Standing[],
    reason: GameOverReason,
    finishedAt = new Date(),
  ): Promise<boolean> {
    if (reason !== "completed" || standings.length < MIN_PLAYERS_TO_RECORD) return false;
    const record: GameRecord = {
      roomCode,
      rounds,
      finishedAt,
      results: standings.map((s) => ({ nickname: s.nickname, score: s.score, rank: s.rank })),
    };
    await this.store.recordGame(record);
    this.cache.clear();
    return true;
  }

  async top(limit: number): Promise<LeaderboardEntry[]> {
    const cached = this.cache.get(limit);
    if (cached) return cached;
    const rows = await this.store.topPlayers(limit);
    // Competition ranking on total score, as in a game's final standings.
    let rank = 0;
    const entries = rows.map((row, index) => {
      if (index === 0 || row.totalScore !== rows[index - 1]!.totalScore) rank = index + 1;
      return { rank, ...row };
    });
    this.cache.set(limit, entries);
    return entries;
  }
}
