/**
 * Scoring rules. See docs/scoring.md for the reasoning and worked examples.
 *
 * Guesser: 100–500 points, scaled linearly by the time left when they guessed.
 * Drawer:  up to 300 points, proportional to the share of guessers who got it.
 * All results are rounded to the nearest 5.
 */

export const GUESSER_MIN_POINTS = 100;
export const GUESSER_MAX_POINTS = 500;
export const DRAWER_MAX_POINTS = 300;

function roundTo5(value: number): number {
  return Math.round(value / 5) * 5;
}

export function guesserPoints(timeLeftMs: number, drawTimeMs: number): number {
  const fraction = Math.min(1, Math.max(0, timeLeftMs / drawTimeMs));
  return roundTo5(GUESSER_MIN_POINTS + (GUESSER_MAX_POINTS - GUESSER_MIN_POINTS) * fraction);
}

export function drawerPoints(correctGuessers: number, totalGuessers: number): number {
  if (totalGuessers <= 0 || correctGuessers <= 0) return 0;
  return roundTo5(DRAWER_MAX_POINTS * Math.min(1, correctGuessers / totalGuessers));
}
