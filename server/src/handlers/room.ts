import {
  NICKNAME_RULES,
  ROOM_CODE_RULES,
  normalizeNickname,
  normalizeRoomCode,
  type JoinedRoomAck,
} from "@dudl/shared";
import type { RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { safe } from "./safe";

function field(payload: unknown, key: string): unknown {
  return typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>)[key] : undefined;
}

export function registerRoomHandlers(io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  /** Removes this socket's player from its current room and notifies remaining members. */
  function leaveCurrentRoom(): void {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return;

    socket.leave(roomCode);
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;

    const room = rooms.leave(roomCode, playerId);
    if (room) io.to(roomCode).emit("room:state", rooms.toState(room));
  }

  socket.on(
    "room:create",
    safe("room:create", (payload: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: JoinedRoomAck) => void;

      const nickname = normalizeNickname(field(payload, "nickname"));
      if (!nickname) return reply({ ok: false, error: NICKNAME_RULES });

      leaveCurrentRoom();

      const { room, player } = rooms.create(socket.id, nickname);
      socket.join(room.code);
      socket.data.roomCode = room.code;
      socket.data.playerId = player.id;

      reply({ ok: true, playerId: player.id, state: rooms.toState(room) });
    }),
  );

  socket.on(
    "room:join",
    safe("room:join", (payload: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: JoinedRoomAck) => void;

      const nickname = normalizeNickname(field(payload, "nickname"));
      if (!nickname) return reply({ ok: false, error: NICKNAME_RULES });
      const code = normalizeRoomCode(field(payload, "code"));
      if (!code) return reply({ ok: false, error: ROOM_CODE_RULES });

      // Already a member of this room: return the current state unchanged.
      if (socket.data.roomCode === code && socket.data.playerId) {
        const room = rooms.get(code);
        if (room) return reply({ ok: true, playerId: socket.data.playerId, state: rooms.toState(room) });
      }

      // Validate the target room before leaving the current one.
      if (!rooms.get(code)) return reply({ ok: false, error: "Room not found. Check the code and try again." });

      leaveCurrentRoom();

      const result = rooms.join(code, socket.id, nickname);
      if (!result.ok) return reply({ ok: false, error: result.error });

      socket.join(code);
      socket.data.roomCode = code;
      socket.data.playerId = result.player.id;

      const state = rooms.toState(result.room);
      reply({ ok: true, playerId: result.player.id, state });
      socket.to(code).emit("room:state", state);
    }),
  );

  socket.on("room:leave", safe("room:leave", leaveCurrentRoom));
  socket.on("disconnect", safe("disconnect", leaveCurrentRoom));
}
