import {
  NICKNAME_NOT_ALLOWED,
  NICKNAME_RULES,
  ROOM_CODE_RULES,
  containsProfanity,
  normalizeNickname,
  normalizeRoomCode,
  PLAYER_ROLES,
  type AckResult,
  type JoinedRoomAck,
  type PlayerRole,
} from "@dudl/shared";
import { systemMessage } from "../chat";
import { config } from "../config";
import { enterLobby, exitLobby, roomListChanged } from "../lobby";
import type { Player, Room, RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { getField } from "../validation/payload";
import { broadcastRoom, currentRoom } from "./context";
import { safe } from "./safe";

export function registerRoomHandlers(io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  /** Connects this socket to a seat: joins the Socket.IO room and records membership. */
  function takeSeat(room: Room, player: Player): void {
    exitLobby(socket);
    socket.join(room.code);
    socket.data.roomCode = room.code;
    socket.data.playerId = player.id;
  }

  function seatReply(room: Room, player: Player): JoinedRoomAck {
    return { ok: true, playerId: player.id, token: player.token, state: rooms.toState(room) };
  }

  /** Detaches this socket from its room without touching the seat itself. */
  function releaseSocket(): { roomCode: string; playerId: string } | null {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return null;
    socket.leave(roomCode);
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;
    return { roomCode, playerId };
  }

  /** Removes a player for good and tells the rest of the room. */
  function removePlayer(roomCode: string, playerId: string, announcement: string): void {
    const room = rooms.leave(roomCode, playerId);
    roomListChanged();
    if (!room) return; // the room was empty and has been deleted
    io.to(roomCode).emit("chat:message", systemMessage(announcement, "warning"));
    broadcastRoom(io, rooms, room);
  }

  /** Leaves the current room on purpose: the seat is given up immediately. */
  function leaveCurrentRoom(): void {
    const seat = releaseSocket();
    if (!seat) return;
    const nickname = rooms.get(seat.roomCode)?.players.get(seat.playerId)?.nickname ?? "A player";
    removePlayer(seat.roomCode, seat.playerId, `${nickname} left the room.`);
  }

  socket.on(
    "room:create",
    safe("room:create", (payload: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: JoinedRoomAck) => void;

      const nickname = normalizeNickname(getField(payload, "nickname"));
      if (!nickname) return reply({ ok: false, error: NICKNAME_RULES });
      if (containsProfanity(nickname)) return reply({ ok: false, error: NICKNAME_NOT_ALLOWED });

      leaveCurrentRoom();
      const { room, player } = rooms.create(socket.id, nickname);
      takeSeat(room, player);

      reply(seatReply(room, player));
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
      if (containsProfanity(nickname)) return reply({ ok: false, error: NICKNAME_NOT_ALLOWED });
      const code = normalizeRoomCode(getField(payload, "code"));
      if (!code) return reply({ ok: false, error: ROOM_CODE_RULES });
      const role: PlayerRole = getField(payload, "spectate") === true ? "spectator" : "player";

      // Already a member of this room: return the current seat unchanged.
      const ctx = currentRoom(socket, rooms);
      if (ctx?.room.code === code) {
        const player = ctx.room.players.get(ctx.playerId);
        if (player) return reply(seatReply(ctx.room, player));
      }

      // Validate the target room before leaving the current one.
      if (!rooms.get(code)) return reply({ ok: false, error: "Room not found. Check the code and try again." });

      leaveCurrentRoom();
      const result = rooms.join(code, socket.id, nickname, role);
      if (!result.ok) return reply({ ok: false, error: result.error });
      takeSeat(result.room, result.player);

      reply(seatReply(result.room, result.player));
      socket.emit("draw:sync", result.room.canvas.snapshot());
      socket.to(code).emit("room:state", rooms.toState(result.room));
      const joined = role === "spectator" ? `${nickname} is watching.` : `${nickname} joined the room.`;
      io.to(code).emit("chat:message", systemMessage(joined, "success"));
      roomListChanged();
    }),
  );

  socket.on(
    "room:rejoin",
    safe("room:rejoin", (payload: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: JoinedRoomAck) => void;

      const code = normalizeRoomCode(getField(payload, "code"));
      const token = getField(payload, "token");
      if (!code || typeof token !== "string" || token.length > 64) {
        return reply({ ok: false, error: "Could not rejoin the room." });
      }

      const ctx = currentRoom(socket, rooms);
      if (ctx && ctx.room.code !== code) leaveCurrentRoom();

      const result = rooms.reconnect(code, token, socket.id);
      if (!result.ok) return reply({ ok: false, error: result.error });
      const { room, player, previousSocketId } = result;

      // The same seat may still be open in another tab: that tab loses it.
      if (previousSocketId && previousSocketId !== socket.id) {
        const previous = io.sockets.sockets.get(previousSocketId);
        if (previous) {
          previous.leave(room.code);
          previous.data.roomCode = undefined;
          previous.data.playerId = undefined;
          previous.emit("room:removed", "replaced");
          enterLobby(previous);
        }
      }

      takeSeat(room, player);
      reply(seatReply(room, player));
      socket.emit("draw:sync", room.canvas.snapshot());
      const secret = room.game.secretFor(player.id);
      if (secret) socket.emit("game:secret", secret);
      socket.to(room.code).emit("chat:message", systemMessage(`${player.nickname} reconnected.`, "success"));
      broadcastRoom(io, rooms, room);
    }),
  );

  socket.on(
    "room:leave",
    safe("room:leave", () => {
      leaveCurrentRoom();
      enterLobby(socket);
    }),
  );

  socket.on(
    "room:kick",
    safe("room:kick", (targetId: unknown) => {
      const ctx = currentRoom(socket, rooms);
      if (!ctx || ctx.room.hostId !== ctx.playerId) return;
      if (typeof targetId !== "string" || targetId === ctx.playerId) return;
      const target = ctx.room.players.get(targetId);
      if (!target) return;

      const targetSocket = target.socketId ? io.sockets.sockets.get(target.socketId) : undefined;
      if (targetSocket) {
        targetSocket.leave(ctx.room.code);
        targetSocket.data.roomCode = undefined;
        targetSocket.data.playerId = undefined;
        targetSocket.emit("room:removed", "kicked");
        enterLobby(targetSocket);
      }
      removePlayer(ctx.room.code, targetId, `${target.nickname} was removed by the host.`);
    }),
  );

  socket.on(
    "room:transferHost",
    safe("room:transferHost", (targetId: unknown) => {
      const ctx = currentRoom(socket, rooms);
      if (!ctx || ctx.room.hostId !== ctx.playerId || typeof targetId !== "string") return;
      if (!rooms.transferHost(ctx.room, targetId)) return;
      const nickname = ctx.room.players.get(targetId)?.nickname ?? "A player";
      io.to(ctx.room.code).emit("chat:message", systemMessage(`${nickname} is now the host.`, "info"));
      broadcastRoom(io, rooms, ctx.room);
    }),
  );

  socket.on(
    "room:setRole",
    safe("room:setRole", (role: unknown, ack: unknown) => {
      if (typeof ack !== "function") return;
      const reply = ack as (result: AckResult) => void;
      if (typeof role !== "string" || !PLAYER_ROLES.includes(role as PlayerRole)) {
        return reply({ ok: false, error: "Unknown role." });
      }
      const ctx = currentRoom(socket, rooms);
      if (!ctx) return reply({ ok: false, error: "You are not in a room." });
      const player = ctx.room.players.get(ctx.playerId);
      if (!player || player.role === role) return reply({ ok: true });

      const error = rooms.setRole(ctx.room, ctx.playerId, role as PlayerRole);
      if (error) return reply({ ok: false, error });

      reply({ ok: true });
      const text = role === "spectator" ? `${player.nickname} is now watching.` : `${player.nickname} joined the game.`;
      io.to(ctx.room.code).emit("chat:message", systemMessage(text, "info"));
      broadcastRoom(io, rooms, ctx.room);
    }),
  );

  // An unexpected disconnect holds the seat; the player can reclaim it with room:rejoin.
  socket.on(
    "disconnect",
    safe("disconnect", () => {
      const seat = releaseSocket();
      if (!seat) return;
      const { roomCode, playerId } = seat;
      const room = rooms.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player) return;

      rooms.disconnect(roomCode, playerId, config.reconnectGraceMs, () => {
        const stillOffline = rooms.get(roomCode)?.players.get(playerId)?.connected === false;
        if (stillOffline) removePlayer(roomCode, playerId, `${player.nickname} left the room.`);
      });
      io.to(roomCode).emit("chat:message", systemMessage(`${player.nickname} lost connection…`, "warning"));
      broadcastRoom(io, rooms, room);
    }),
  );
}
