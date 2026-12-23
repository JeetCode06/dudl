import {
  DRAW_TIME_OPTIONS,
  HINT_OPTIONS,
  ROUND_OPTIONS,
  WORD_DIFFICULTIES,
  WORD_SOURCES,
  type EditableSettings,
  type WordDifficulty,
  type WordSource,
} from "@dudl/shared";
import { getField } from "./payload";

function pick<T extends number | string>(value: unknown, allowed: readonly T[]): T | undefined {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : undefined;
}

/**
 * Accepts only known settings with allowed values. Returns null if nothing
 * valid was supplied.
 */
export function parseSettingsUpdate(payload: unknown): Partial<EditableSettings> | null {
  const changes: Partial<EditableSettings> = {};
  const rounds = pick(getField(payload, "rounds"), ROUND_OPTIONS);
  const drawTimeSec = pick(getField(payload, "drawTimeSec"), DRAW_TIME_OPTIONS);
  const hints = pick(getField(payload, "hints"), HINT_OPTIONS);
  const wordSource = pick<WordSource>(getField(payload, "wordSource"), WORD_SOURCES);
  const difficulty = pick<WordDifficulty>(getField(payload, "difficulty"), WORD_DIFFICULTIES);
  const isPublic = getField(payload, "isPublic");

  if (rounds !== undefined) changes.rounds = rounds;
  if (drawTimeSec !== undefined) changes.drawTimeSec = drawTimeSec;
  if (hints !== undefined) changes.hints = hints;
  if (wordSource !== undefined) changes.wordSource = wordSource;
  if (difficulty !== undefined) changes.difficulty = difficulty;
  if (typeof isPublic === "boolean") changes.isPublic = isPublic;
  return Object.keys(changes).length > 0 ? changes : null;
}
