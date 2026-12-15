import { DRAW_TIME_OPTIONS, ROUND_OPTIONS, type EditableSettings } from "@dudl/shared";
import { getField } from "./payload";

function pick<T extends number>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "number" && (allowed as readonly number[]).includes(value) ? (value as T) : undefined;
}

/**
 * Accepts only known settings with allowed values. Returns null if nothing
 * valid was supplied.
 */
export function parseSettingsUpdate(payload: unknown): Partial<EditableSettings> | null {
  const changes: Partial<EditableSettings> = {};
  const rounds = pick(getField(payload, "rounds"), ROUND_OPTIONS);
  const drawTimeSec = pick(getField(payload, "drawTimeSec"), DRAW_TIME_OPTIONS);
  if (rounds !== undefined) changes.rounds = rounds;
  if (drawTimeSec !== undefined) changes.drawTimeSec = drawTimeSec;
  return Object.keys(changes).length > 0 ? changes : null;
}
