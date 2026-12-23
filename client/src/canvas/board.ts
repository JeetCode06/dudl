import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_BRUSH_SIZE,
  DEFAULT_COLOR,
  MAX_STROKE_POINTS,
  type DrawTool,
  type Stroke,
} from "@dudl/shared";
import { createId } from "../id";
import { clearSurface, drawStroke, renderToPng } from "./renderer";

export interface ToolSettings {
  tool: DrawTool;
  color: string;
  size: number;
}

/** Notified about changes made by the local user (not about remote updates). */
export interface BoardListener {
  onStrokeStart(stroke: Stroke): void;
  onStrokePoints(id: string, points: number[]): void;
  onStrokeEnd(id: string): void;
  onClear(): void;
}

/** Minimum distance (logical units) between recorded points. Filters jitter and reduces data. */
const MIN_POINT_DISTANCE = 1.5;

/**
 * Owns a <canvas>: the list of strokes (the drawing's source of truth),
 * pointer input, and rendering at the device's pixel density.
 */
export class DrawingBoard {
  private readonly ctx: CanvasRenderingContext2D;
  private strokes: Stroke[] = [];
  private readonly byId = new Map<string, Stroke>();
  private listener: BoardListener | null = null;
  private readonly changeListeners = new Set<() => void>();
  private active: { stroke: Stroke; pointerId: number } | null = null;
  private settings: ToolSettings = { tool: "brush", color: DEFAULT_COLOR, size: DEFAULT_BRUSH_SIZE };
  private enabled = true;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context is not supported");
    this.ctx = ctx;

    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerup", this.handlePointerEnd);
    canvas.addEventListener("pointercancel", this.handlePointerEnd);

    canvas.dataset.tool = this.settings.tool;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  setListener(listener: BoardListener | null): void {
    this.listener = listener;
  }

  /** Called whenever the drawing or the enabled state changes (e.g. to update undo buttons). */
  onChange(callback: () => void): void {
    this.changeListeners.add(callback);
  }

  private changed(): void {
    for (const callback of this.changeListeners) callback();
  }

  // Settings

  getSettings(): Readonly<ToolSettings> {
    return this.settings;
  }

  setTool(tool: DrawTool): void {
    this.settings = { ...this.settings, tool };
    this.canvas.dataset.tool = tool;
  }

  setColor(color: string): void {
    this.settings = { ...this.settings, color };
  }

  setSize(size: number): void {
    this.settings = { ...this.settings, size };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.canvas.dataset.enabled = String(enabled);
    if (!enabled) this.finishActiveStroke();
    this.changed();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  // Drawing state

  getStrokes(): readonly Stroke[] {
    return this.strokes;
  }

  /** Ends a stroke in progress (e.g. before an undo). */
  endStroke(): void {
    this.finishActiveStroke();
  }

  /** The drawing as a 1600×1200 PNG, independent of the screen size. */
  exportPng(): Promise<Blob> {
    return renderToPng(this.strokes);
  }

  /** Clears the canvas without notifying the listener (used for remote clears and resets). */
  clear(): void {
    this.finishActiveStroke();
    this.strokes = [];
    this.byId.clear();
    this.redraw();
    this.changed();
  }

  /** Clears the canvas as a user action and notifies the listener. */
  clearAndNotify(): void {
    this.clear();
    this.listener?.onClear();
  }

  /** Replaces the whole drawing, e.g. with the server's snapshot on joining a room. */
  loadStrokes(strokes: readonly Stroke[]): void {
    this.finishActiveStroke();
    this.strokes = strokes.map((s) => ({ ...s, points: [...s.points] }));
    this.byId.clear();
    for (const stroke of this.strokes) this.byId.set(stroke.id, stroke);
    this.redraw();
    this.changed();
  }

  /** Removes a stroke (undo) and repaints. Returns the removed stroke, if it existed. */
  removeStroke(id: string): Stroke | undefined {
    const stroke = this.byId.get(id);
    if (!stroke) return undefined;
    if (this.active?.stroke.id === id) this.active = null;
    this.byId.delete(id);
    this.strokes = this.strokes.filter((s) => s.id !== id);
    this.redraw();
    this.changed();
    return stroke;
  }

  // Remote updates

  applyRemoteStroke(stroke: Stroke): void {
    if (this.byId.has(stroke.id)) return;
    const copy: Stroke = { ...stroke, points: [...stroke.points] };
    this.strokes.push(copy);
    this.byId.set(copy.id, copy);
    drawStroke(this.ctx, copy);
    this.changed();
  }

  applyRemotePoints(id: string, points: readonly number[]): void {
    const stroke = this.byId.get(id);
    if (!stroke) return;
    const from = stroke.points.length / 2;
    stroke.points.push(...points);
    drawStroke(this.ctx, stroke, from);
  }

  /** Repaints every stroke. Used after resizing or replacing the stroke list. */
  redraw(): void {
    clearSurface(this.ctx);
    for (const stroke of this.strokes) drawStroke(this.ctx, stroke);
  }

  // Rendering

  /** Matches the canvas buffer to its displayed size × devicePixelRatio, then redraws. */
  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width; // also resets the context state
      this.canvas.height = height;
    }

    // Map logical units to device pixels; all drawing code uses logical units.
    this.ctx.setTransform(width / CANVAS_WIDTH, 0, 0, height / CANVAS_HEIGHT, 0, 0);
    this.redraw();
  }

  /** Converts a pointer position to logical coordinates, clamped to the surface. */
  private toLogical(event: PointerEvent): [number, number] {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    const round = (v: number) => Math.round(v * 10) / 10;
    return [
      round(Math.min(Math.max(x, 0), CANVAS_WIDTH)),
      round(Math.min(Math.max(y, 0), CANVAS_HEIGHT)),
    ];
  }

  // Pointer input (mouse, touch and pen share one code path)

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this.enabled || this.active || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* capture is best-effort */
    }

    const [x, y] = this.toLogical(event);
    if (this.settings.tool === "fill") {
      this.addFill(x, y);
      return;
    }
    this.startStroke(x, y, event.pointerId);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.active || event.pointerId !== this.active.pointerId) return;
    event.preventDefault();

    // Coalesced events contain the intermediate positions the browser merged
    // into this one event, which keeps fast strokes smooth.
    const coalesced = event.getCoalescedEvents?.() ?? [];
    const samples = coalesced.length > 0 ? coalesced : [event];

    for (const sample of samples) {
      const [x, y] = this.toLogical(sample);
      this.addPoint(x, y);
    }
  };

  private readonly handlePointerEnd = (event: PointerEvent): void => {
    if (!this.active || event.pointerId !== this.active.pointerId) return;
    this.finishActiveStroke();
  };

  // Stroke lifecycle

  /** A fill is a complete one-point stroke: it is drawn and sent straight away. */
  private addFill(x: number, y: number): void {
    const { color, size } = this.settings;
    const fill: Stroke = { id: createId(), tool: "fill", color, size, points: [x, y] };
    this.strokes.push(fill);
    this.byId.set(fill.id, fill);
    drawStroke(this.ctx, fill);
    this.listener?.onStrokeStart({ ...fill, points: [x, y] });
    this.changed();
  }

  private startStroke(x: number, y: number, pointerId: number): void {
    const { tool, color, size } = this.settings;
    const stroke: Stroke = { id: createId(), tool, color, size, points: [x, y] };
    this.strokes.push(stroke);
    this.byId.set(stroke.id, stroke);
    this.active = { stroke, pointerId };
    drawStroke(this.ctx, stroke);
    this.listener?.onStrokeStart({ ...stroke, points: [x, y] });
    this.changed();
  }

  private addPoint(x: number, y: number): void {
    if (!this.active) return;
    const { stroke, pointerId } = this.active;
    const pts = stroke.points;

    const lastX = pts[pts.length - 2] ?? x;
    const lastY = pts[pts.length - 1] ?? y;
    if (Math.hypot(x - lastX, y - lastY) < MIN_POINT_DISTANCE) return;

    // Split very long strokes so each one stays a bounded size.
    if (pts.length / 2 >= MAX_STROKE_POINTS) {
      this.finishActiveStroke();
      this.startStroke(lastX, lastY, pointerId);
      return this.addPoint(x, y);
    }

    pts.push(x, y);
    drawStroke(this.ctx, stroke, pts.length / 2 - 1);
    this.listener?.onStrokePoints(stroke.id, [x, y]);
  }

  private finishActiveStroke(): void {
    if (!this.active) return;
    const { id } = this.active.stroke;
    this.active = null;
    this.listener?.onStrokeEnd(id);
  }
}
