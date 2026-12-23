/**
 * Logical drawing surface. Stroke coordinates and brush sizes are expressed in
 * this coordinate space, independent of the screen size of any client.
 */
export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 600;
export const CANVAS_BACKGROUND = "#ffffff";

export const BRUSH_SIZES = [4, 10, 20, 36] as const;
export const DEFAULT_BRUSH_SIZE = BRUSH_SIZES[1];

/** Long strokes are split into segments of at most this many points. */
export const MAX_STROKE_POINTS = 500;

/** Clients buffer new points and send them at most this often. */
export const POINT_BATCH_INTERVAL_MS = 40;
/** Maximum points in a single draw:points message. */
export const MAX_POINTS_PER_BATCH = 128;

/** Per-room limits that bound server memory use. */
export const MAX_CANVAS_STROKES = 5000;
export const MAX_CANVAS_POINTS = 100_000;

export const STROKE_ID_PATTERN = /^[a-z0-9]{6,40}$/i;

export const PALETTE = [
  { name: "Black", hex: "#000000" },
  { name: "Dark grey", hex: "#4b5563" },
  { name: "Grey", hex: "#9ca3af" },
  { name: "White", hex: "#ffffff" },
  { name: "Red", hex: "#ef4444" },
  { name: "Dark red", hex: "#991b1b" },
  { name: "Orange", hex: "#f97316" },
  { name: "Brown", hex: "#92400e" },
  { name: "Yellow", hex: "#facc15" },
  { name: "Lime", hex: "#84cc16" },
  { name: "Green", hex: "#16a34a" },
  { name: "Dark green", hex: "#14532d" },
  { name: "Sky blue", hex: "#38bdf8" },
  { name: "Blue", hex: "#2563eb" },
  { name: "Navy", hex: "#1e3a8a" },
  { name: "Purple", hex: "#9333ea" },
  { name: "Pink", hex: "#ec4899" },
  { name: "Peach", hex: "#fcd5b5" },
] as const;

export const DEFAULT_COLOR = PALETTE[0].hex;

/**
 * "fill" is a flood fill: a stroke with exactly one point (where the fill
 * starts) whose colour spreads to the connected area around it.
 */
export type DrawTool = "brush" | "eraser" | "fill";
export const DRAW_TOOLS: readonly DrawTool[] = ["brush", "eraser", "fill"];

export interface Stroke {
  id: string;
  tool: DrawTool;
  /** Hex colour (#rrggbb). Ignored when tool is "eraser". */
  color: string;
  size: number;
  /** Flat coordinate list in logical units: [x0, y0, x1, y1, ...]. */
  points: number[];
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}
