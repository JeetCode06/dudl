import { MAX_POINTS_PER_BATCH, POINT_BATCH_INTERVAL_MS } from "@dudl/shared";
import type { GameClientSocket } from "../socket";
import type { DrawingBoard } from "./board";

/**
 * Connects a board to the server.
 *
 * Outgoing: a stroke's first point is sent immediately (draw:start); later
 * points are buffered and sent in batches every POINT_BATCH_INTERVAL_MS, or
 * sooner when a batch fills up or the stroke ends.
 *
 * Incoming: strokes from other players are applied to the board as they arrive.
 */
export function syncBoardWithServer(board: DrawingBoard, socket: GameClientSocket): void {
  const pending = new Map<string, number[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush(): void {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const maxValues = MAX_POINTS_PER_BATCH * 2;
    for (const [id, points] of pending) {
      for (let i = 0; i < points.length; i += maxValues) {
        socket.emit("draw:points", { id, points: points.slice(i, i + maxValues) });
      }
    }
    pending.clear();
  }

  function scheduleFlush(): void {
    timer ??= setTimeout(flush, POINT_BATCH_INTERVAL_MS);
  }

  board.setListener({
    onStrokeStart(stroke) {
      flush(); // keep earlier points ahead of the new stroke
      socket.emit("draw:start", stroke);
    },
    onStrokePoints(id, points) {
      let buffer = pending.get(id);
      if (!buffer) pending.set(id, (buffer = []));
      buffer.push(...points);
      if (buffer.length >= MAX_POINTS_PER_BATCH * 2) flush();
      else scheduleFlush();
    },
    onStrokeEnd() {
      flush();
    },
    onClear() {
      pending.clear();
      if (timer) clearTimeout(timer);
      timer = null;
      socket.emit("draw:clear");
    },
  });

  socket.on("draw:sync", (strokes) => board.loadStrokes(strokes));
  socket.on("draw:start", (stroke) => board.applyRemoteStroke(stroke));
  socket.on("draw:points", ({ id, points }) => board.applyRemotePoints(id, points));
  socket.on("draw:clear", () => board.clear());
}
