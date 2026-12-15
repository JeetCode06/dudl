import {
  NICKNAME_RULES,
  ROOM_CODE_RULES,
  normalizeNickname,
  normalizeRoomCode,
  type JoinedRoomAck,
} from "@dudl/shared";
import type { RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { systemMessage } from "../chat";
import { enterLobby, exitLobby, roomListChanged } from "../lobby";
import { getField } from "../validation/payload";
import { broadcastRoom } from "./context";
import { safe } from "./safe";

export function registerRoomHandlers(io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  /** Removes this socket's player from its current room and notifies remaining members. */
  function leaveCurrentRoom(): void {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return;

    socket.leave(roomCode);
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;

    const nickname = rooms.get(roomCode)?.players.get(playerId)?.nickname;
    const room = rooms.leave(roomCode, playerId);
    if (!room) {
      roomListChanged(); // the room was deleted
      return;
    }
    if (nickname) io.to(roomCode).emit("chat:message", systemMessage(`${nickname} left the room.`, "warning"));
    broadcastRoom(io, rooms, room);
  }

  socket.on(
    "room:create",
    safe("room:create", (payload: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: JoinedRoomAck) => void;

      const nickname = normalizeNickname(getField(payload, "nickname"));
      if (!nickname) return reply({ ok: false, error: NICKNAME_RULES });

      leaveCurrentRoom();

      const { room, player } = rooms.create(socket.id, nickname);
      exitLobby(socket);
      socket.join(room.code);
      socket.data.roomCode = room.code;
      socket.data.playerId = player.id;

      reply({ ok: true, playerId: player.id, state: rooms.toState(room) });
      socket.emit("draw:sync", room.canvas.snapshot());
      roomListChanged();
    }),
  );

  socket.on(
    "room:join",
    safe("room:join", (payload: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: JoinedRoomAck) => void;

      const nickname = normalizeNickname(getField(payload, "nickname"));
      if (!nickname) return reply({ ok: false, error: NICKNAME_RULES });
      const code = normalizeRoomCode(getField(payload, "code"));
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

      exitLobby(socket);
      socket.join(code);
      socket.data.roomCode = code;
      socket.data.playerId = result.player.id;

      const state = rooms.toState(result.room);
      reply({ ok: true, playerId: result.player.id, state });
      socket.emit("draw:sync", result.room.canvas.snapshot());
      socket.to(code).emit("room:state", state);
      io.to(code).emit("chat:message", systemMessage(`${nickname} joined the room.`, "success"));
      roomListChanged();
    }),
  );

  socket.on(
    "room:leave",
    safe("room:leave", () => {
      leaveCurrentRoom();
      enterLobby(socket);
    }),
  );
  socket.on("disconnect", safe("disconnect", leaveCurrentRoom));
}
