import { MAX_POINTS_PER_BATCH, POINT_BATCH_INTERVAL_MS, type Stroke } from "@dudl/shared";
import type { GameClientSocket } from "../socket";
import type { DrawingBoard } from "./board";

/** Undo/redo for the toolbar. The server decides; the client mirrors the result. */
export interface HistoryControls {
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Called whenever canUndo/canRedo may have changed. */
  onChange(callback: () => void): void;
}

/**
 * Connects a board to the server.
 *
 * Outgoing: a stroke's first point is sent immediately (draw:start); later
 * points are buffered and sent in batches every POINT_BATCH_INTERVAL_MS, or
 * sooner when a batch fills up or the stroke ends.
 *
 * Incoming: strokes from other players are applied to the board as they arrive.
 *
 * Undo/redo: requests go to the server, which removes or restores the stroke
 * for everyone (draw:remove / draw:start). A local copy of the undone strokes
 * is kept only to know whether "redo" is available.
 */
export function syncBoardWithServer(board: DrawingBoard, socket: GameClientSocket): HistoryControls {
  const pending = new Map<string, number[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Strokes this client saw undone, most recent last. */
  let undone: Stroke[] = [];
  const historyListeners = new Set<() => void>();
  const notifyHistory = () => historyListeners.forEach((callback) => callback());
  board.onChange(notifyHistory);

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

  function resetHistory(): void {
    undone = [];
    notifyHistory();
  }

  board.setListener({
    onStrokeStart(stroke) {
      flush(); // keep earlier points ahead of the new stroke
      socket.emit("draw:start", stroke);
      resetHistory(); // drawing something new discards the redo history (the server does the same)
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
      resetHistory();
    },
  });

  socket.on("draw:sync", (strokes) => {
    board.loadStrokes(strokes);
    resetHistory();
  });
  socket.on("draw:start", (stroke) => {
    if (undone.at(-1)?.id === stroke.id) undone.pop(); // a redo coming back
    board.applyRemoteStroke(stroke);
  });
  socket.on("draw:points", ({ id, points }) => board.applyRemotePoints(id, points));
  socket.on("draw:clear", () => {
    board.clear();
    resetHistory();
  });
  socket.on("draw:remove", (id) => {
    const removed = board.removeStroke(id);
    if (removed) {
      undone.push(removed);
      notifyHistory();
    }
  });

  return {
    undo() {
      if (!board.isEnabled) return;
      board.endStroke();
      flush(); // the server must have every point before it removes the stroke
      socket.emit("draw:undo");
    },
    redo() {
      if (!board.isEnabled) return;
      socket.emit("draw:redo");
    },
    canUndo: () => board.isEnabled && board.getStrokes().length > 0,
    canRedo: () => board.isEnabled && undone.length > 0,
    onChange(callback) {
      historyListeners.add(callback);
    },
  };
}
