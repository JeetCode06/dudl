import type { AckResult, RoomState } from "./types";

/**
 * Socket event contract. Both Server and Socket are parameterised with these
 * interfaces, so event names and payloads are type-checked on each side.
 * Payloads are still validated at runtime on the server.
 *
 * Naming: "<domain>:<action>".
 */

export type JoinedRoomAck = AckResult<{ playerId: string; state: RoomState }>;

export interface ServerToClientEvents {
  /** Full room snapshot, sent whenever membership or host changes. */
  "room:state": (state: RoomState) => void;
}

export interface ClientToServerEvents {
  "room:create": (payload: { nickname: string }, ack: (result: JoinedRoomAck) => void) => void;
  "room:join": (payload: { nickname: string; code: string }, ack: (result: JoinedRoomAck) => void) => void;
  "room:leave": () => void;
}

/** Per-socket data stored on the server (socket.data). */
export interface SocketData {
  playerId?: string;
  roomCode?: string;
}
