/**
 * Two tables: one row per finished game, and one row per player in that game.
 * The leaderboard is computed from these with GROUP BY, so it never goes out
 * of step with the history it is built from.
 */
export function schemaSql(idColumn: string, timeColumn: string): string {
  return `
    CREATE TABLE IF NOT EXISTS games (
      id ${idColumn},
      room_code TEXT NOT NULL,
      rounds INTEGER NOT NULL,
      finished_at ${timeColumn} NOT NULL
    );
    CREATE TABLE IF NOT EXISTS game_players (
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      nickname TEXT NOT NULL,
      nickname_key TEXT NOT NULL,
      score INTEGER NOT NULL,
      rank INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS game_players_nickname_key ON game_players (nickname_key);
    CREATE INDEX IF NOT EXISTS game_players_game_id ON game_players (game_id);
  `;
}

/**
 * Totals per player. The display name is the spelling used in their most
 * recent game. Placeholder syntax and integer casts differ between drivers,
 * so the caller supplies them.
 */
export function topPlayersSql(limitPlaceholder: string, int: (expr: string) => string): string {
  return `
    SELECT
      (SELECT latest.nickname FROM game_players latest
        WHERE latest.nickname_key = p.nickname_key
        ORDER BY latest.game_id DESC LIMIT 1) AS nickname,
      ${int("COUNT(*)")} AS games_played,
      ${int("SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END)")} AS wins,
      ${int("SUM(p.score)")} AS total_score,
      ${int("MAX(p.score)")} AS best_score
    FROM game_players p
    GROUP BY p.nickname_key
    ORDER BY total_score DESC, wins DESC, games_played ASC, p.nickname_key ASC
    LIMIT ${limitPlaceholder}
  `;
}

export interface TopPlayerRow {
  nickname: string;
  games_played: number;
  wins: number;
  total_score: number;
  best_score: number;
}

export function toLeaderboardRow(row: TopPlayerRow) {
  return {
    nickname: row.nickname,
    gamesPlayed: Number(row.games_played),
    wins: Number(row.wins),
    totalScore: Number(row.total_score),
    bestScore: Number(row.best_score),
  };
}
