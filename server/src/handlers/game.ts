import type { AckResult } from "@dudl/shared";
import type { RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { parseSettingsUpdate } from "../validation/settings";
import { broadcastRoom, currentRoom } from "./context";
import { safe } from "./safe";

export function registerGameHandlers(io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  socket.on(
    "game:start",
    safe("game:start", (ack: unknown) => {
      const reply = typeof ack === "function" ? (ack as (result: AckResult) => void) : () => {};

      const ctx = currentRoom(socket, rooms);
      if (!ctx) return reply({ ok: false, error: "You are not in a room." });
      if (ctx.room.hostId !== ctx.playerId) return reply({ ok: false, error: "Only the host can start the game." });

      const error = ctx.room.game.start();
      if (error) return reply({ ok: false, error });

      reply({ ok: true });
      broadcastRoom(io, rooms, ctx.room);
    }),
  );

  socket.on(
    "game:chooseWord",
    safe("game:chooseWord", (index: unknown) => {
      if (typeof index !== "number" || !Number.isInteger(index)) return;
      const ctx = currentRoom(socket, rooms);
      if (!ctx) return;
      if (ctx.room.game.chooseWord(ctx.playerId, index)) broadcastRoom(io, rooms, ctx.room);
    }),
  );

  socket.on(
    "game:returnToLobby",
    safe("game:returnToLobby", () => {
      const ctx = currentRoom(socket, rooms);
      if (!ctx || ctx.room.hostId !== ctx.playerId) return;
      if (ctx.room.game.returnToLobby()) broadcastRoom(io, rooms, ctx.room);
    }),
  );

  socket.on(
    "game:updateSettings",
    safe("game:updateSettings", (payload: unknown) => {
      const ctx = currentRoom(socket, rooms);
      if (!ctx || ctx.room.hostId !== ctx.playerId) return;
      const changes = parseSettingsUpdate(payload);
      if (changes && ctx.room.game.updateSettings(changes)) broadcastRoom(io, rooms, ctx.room);
    }),
  );
}
