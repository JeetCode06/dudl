import { CANVAS_BACKGROUND, CANVAS_HEIGHT, CANVAS_WIDTH, type Stroke } from "@dudl/shared";

/** Fills the whole logical surface with the background colour. */
export function clearSurface(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = CANVAS_BACKGROUND;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

/**
 * Draws a stroke, or only the part of it from point index `fromPoint` onwards.
 * Partial drawing lets an in-progress stroke be rendered incrementally without
 * repainting the whole canvas on every pointer move.
 */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, fromPoint = 0): void {
  const pts = stroke.points;
  const count = Math.floor(pts.length / 2);
  if (count === 0) return;

  const color = stroke.tool === "eraser" ? CANVAS_BACKGROUND : stroke.color;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const x = (i: number) => pts[i * 2] ?? 0;
  const y = (i: number) => pts[i * 2 + 1] ?? 0;

  if (count === 1) {
    if (fromPoint > 0) return;
    ctx.beginPath();
    ctx.arc(x(0), y(0), stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const start = Math.max(1, fromPoint);
  if (start >= count) return;

  ctx.beginPath();
  ctx.moveTo(x(start - 1), y(start - 1));
  for (let i = start; i < count; i++) ctx.lineTo(x(i), y(i));
  ctx.stroke();
}
