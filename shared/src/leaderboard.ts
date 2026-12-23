/** One row of the all-time leaderboard. Players are grouped by nickname, ignoring case. */
export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  gamesPlayed: number;
  wins: number;
  totalScore: number;
  bestScore: number;
}

/** Response body of GET /api/leaderboard. */
export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
}

export const LEADERBOARD_DEFAULT_LIMIT = 10;
export const LEADERBOARD_MAX_LIMIT = 50;
