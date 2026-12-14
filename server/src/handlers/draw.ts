import type { Room, RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { parseStroke, parseStrokePoints } from "../validation/drawing";
import { safe } from "./safe";

/**
 * Relays drawing events to the rest of the room after validating them and
 * recording them in the room's CanvasState. The sender is excluded from the
 * broadcast because it has already rendered the stroke locally.
 */
export function registerDrawHandlers(_io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  /** Returns the sender's room if they are allowed to draw in it. */
  function drawableRoom(): { room: Room; playerId: string } | null {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return null;
    const room = rooms.get(roomCode);
    if (!room || !rooms.canDraw(room, playerId)) return null;
    return { room, playerId };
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
}
