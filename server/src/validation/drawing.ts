import {
  BRUSH_SIZES,
  CANVAS_HEIGHT,
  DRAW_TOOLS,
  CANVAS_WIDTH,
  MAX_POINTS_PER_BATCH,
  STROKE_ID_PATTERN,
  isHexColor,
  type DrawTool,
  type Stroke,
  type StrokePoints,
} from "@dudl/shared";
import { getField } from "./payload";

function parseStrokeId(value: unknown): string | null {
  return typeof value === "string" && STROKE_ID_PATTERN.test(value) ? value : null;
}

/**
 * Validates a flat coordinate list: even length, 1..maxPoints points, every
 * value a finite number inside the logical canvas. Values are rounded to one
 * decimal place.
 */
export function parsePoints(value: unknown, maxPoints: number): number[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0 || value.length % 2 !== 0 || value.length > maxPoints * 2) return null;

  const points: number[] = new Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const v: unknown = value[i];
    const max = i % 2 === 0 ? CANVAS_WIDTH : CANVAS_HEIGHT;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) return null;
    points[i] = Math.round(v * 10) / 10;
  }
  return points;
}

export function parseStroke(payload: unknown): Stroke | null {
  const id = parseStrokeId(getField(payload, "id"));
  const tool = getField(payload, "tool");
  const color = getField(payload, "color");
  const size = getField(payload, "size");
  const points = parsePoints(getField(payload, "points"), MAX_POINTS_PER_BATCH);

  if (!id || !points) return null;
  if (!DRAW_TOOLS.includes(tool as DrawTool)) return null;
  if (tool === "fill" && points.length !== 2) return null; // a fill is a single point
  if (!isHexColor(color)) return null;
  if (!BRUSH_SIZES.includes(size as (typeof BRUSH_SIZES)[number])) return null;

  return { id, tool: tool as DrawTool, color: color.toLowerCase(), size: size as number, points };
}

export function parseStrokePoints(payload: unknown): StrokePoints | null {
  const id = parseStrokeId(getField(payload, "id"));
  const points = parsePoints(getField(payload, "points"), MAX_POINTS_PER_BATCH);
  return id && points ? { id, points } : null;
}
