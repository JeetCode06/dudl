import type { Room, RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { parseStroke, parseStrokePoints } from "../validation/drawing";
import { currentRoom } from "./context";
import { safe } from "./safe";

/**
 * Relays drawing events to the rest of the room after validating them and
 * recording them in the room's CanvasState. New strokes exclude the sender
 * from the broadcast because it has already rendered them locally. Undo and
 * redo are decided by the server, so their result goes to everyone.
 */
export function registerDrawHandlers(io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  /** Returns the sender's room if they are allowed to draw in it right now. */
  function drawableRoom(): { room: Room; playerId: string } | null {
    const ctx = currentRoom(socket, rooms);
    return ctx && rooms.canDraw(ctx.room, ctx.playerId) ? ctx : null;
  }

  socket.on(
    "draw:start",
    safe("draw:start", (payload: unknown) => {
      const ctx = drawableRoom();
      if (!ctx) return;
      const stroke = parseStroke(payload);
      if (!stroke || !ctx.room.canvas.start(stroke, ctx.playerId)) return;
      socket.to(ctx.room.code).emit("draw:start", stroke);
    }),
  );

  socket.on(
    "draw:points",
    safe("draw:points", (payload: unknown) => {
      const ctx = drawableRoom();
      if (!ctx) return;
      const batch = parseStrokePoints(payload);
      if (!batch || !ctx.room.canvas.append(batch.id, ctx.playerId, batch.points)) return;
      socket.to(ctx.room.code).emit("draw:points", batch);
    }),
  );

  socket.on(
    "draw:clear",
    safe("draw:clear", () => {
      const ctx = drawableRoom();
      if (!ctx) return;
      ctx.room.canvas.clear();
      socket.to(ctx.room.code).emit("draw:clear");
    }),
  );

  socket.on(
    "draw:undo",
    safe("draw:undo", () => {
      const ctx = drawableRoom();
      if (!ctx) return;
      const id = ctx.room.canvas.undo(ctx.playerId);
      if (id) io.to(ctx.room.code).emit("draw:remove", id);
    }),
  );

  socket.on(
    "draw:redo",
    safe("draw:redo", () => {
      const ctx = drawableRoom();
      if (!ctx) return;
      const stroke = ctx.room.canvas.redo(ctx.playerId);
      if (stroke) io.to(ctx.room.code).emit("draw:start", stroke);
    }),
  );
}
