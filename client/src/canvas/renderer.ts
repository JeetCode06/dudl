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

  const x = (i: number) => pts[i * 2] ?? 0;
  const y = (i: number) => pts[i * 2 + 1] ?? 0;

  if (stroke.tool === "fill") {
    if (fromPoint > 0) return;
    // Flood fill works on real pixels, so convert the logical point to device pixels.
    const scaleX = ctx.canvas.width / CANVAS_WIDTH;
    const scaleY = ctx.canvas.height / CANVAS_HEIGHT;
    floodFill(ctx, x(0) * scaleX, y(0) * scaleY, stroke.color);
    return;
  }

  const color = stroke.tool === "eraser" ? CANVAS_BACKGROUND : stroke.color;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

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

/** Sum of per-channel differences up to which a pixel counts as "the same colour". */
const FILL_TOLERANCE = 48;

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/**
 * Scanline flood fill in device pixels. Starting at (px, py), recolours the
 * connected region of pixels similar to the starting pixel, then grows the
 * region by one pixel so the anti-aliased edges of lines are covered too
 * (otherwise a faint halo stays visible around filled shapes).
 */
export function floodFill(ctx: CanvasRenderingContext2D, px: number, py: number, hex: string): void {
  const { width, height } = ctx.canvas;
  if (width === 0 || height === 0) return;
  const startX = Math.min(width - 1, Math.max(0, Math.floor(px)));
  const startY = Math.min(height - 1, Math.max(0, Math.floor(py)));

  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const [fr, fg, fb] = hexToRgb(hex);
  const s = (startY * width + startX) * 4;
  const tr = data[s]!;
  const tg = data[s + 1]!;
  const tb = data[s + 2]!;
  if (tr === fr && tg === fg && tb === fb) return; // already this colour

  const filled = new Uint8Array(width * height);
  const matches = (p: number): boolean => {
    if (filled[p]) return false;
    const i = p * 4;
    return Math.abs(data[i]! - tr) + Math.abs(data[i + 1]! - tg) + Math.abs(data[i + 2]! - tb) <= FILL_TOLERANCE;
  };

  // Each stack entry is a seed pixel; from it we fill a whole horizontal run
  // and queue at most one seed per run in the rows above and below.
  const stack = [startY * width + startX];
  while (stack.length > 0) {
    const seed = stack.pop()!;
    if (!matches(seed)) continue;
    const y = Math.floor(seed / width);
    const rowStart = y * width;
    const rowEnd = rowStart + width;

    let left = seed;
    while (left > rowStart && matches(left - 1)) left--;

    let seedAbove = false;
    let seedBelow = false;
    for (let p = left; p < rowEnd && matches(p); p++) {
      filled[p] = 1;
      if (y > 0) {
        const up = p - width;
        if (matches(up)) {
          if (!seedAbove) stack.push(up);
          seedAbove = true;
        } else seedAbove = false;
      }
      if (y < height - 1) {
        const down = p + width;
        if (matches(down)) {
          if (!seedBelow) stack.push(down);
          seedBelow = true;
        } else seedBelow = false;
      }
    }
  }

  // Paint the region plus a one-pixel border around it.
  for (let p = 0; p < filled.length; p++) {
    const x = p % width;
    const inRegion =
      filled[p] === 1 ||
      (x > 0 && filled[p - 1] === 1) ||
      (x < width - 1 && filled[p + 1] === 1) ||
      (p >= width && filled[p - width] === 1) ||
      (p + width < filled.length && filled[p + width] === 1);
    if (!inRegion) continue;
    const i = p * 4;
    data[i] = fr;
    data[i + 1] = fg;
    data[i + 2] = fb;
    data[i + 3] = 255;
  }

  ctx.putImageData(image, 0, 0);
}

/** Renders strokes onto a new canvas of fixed size and returns it as a PNG. */
export function renderToPng(strokes: readonly Stroke[], scale = 2): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH * scale;
  canvas.height = CANVAS_HEIGHT * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas 2D context is not supported"));

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  clearSurface(ctx);
  for (const stroke of strokes) drawStroke(ctx, stroke);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not export the drawing"))), "image/png");
  });
}
