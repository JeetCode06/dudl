import { roomListChanged } from "../lobby";
import type { Room, RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";

/** The room and player id of the socket's current membership, if any. */
export function currentRoom(socket: GameSocket, rooms: RoomManager): { room: Room; playerId: string } | null {
  const { roomCode, playerId } = socket.data;
  if (!roomCode || !playerId) return null;
  const room = rooms.get(roomCode);
  if (!room || !room.players.has(playerId)) return null;
  return { room, playerId };
}

/** Sends the latest room state to every member of the room. */
export function broadcastRoom(io: GameServer, rooms: RoomManager, room: Room): void {
  io.to(room.code).emit("room:state", rooms.toState(room));
  roomListChanged();
}
