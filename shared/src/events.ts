import type { Stroke } from "./drawing";
import type { AckResult, RoomState } from "./types";

/**
 * Socket event contract. Both Server and Socket are parameterised with these
 * interfaces, so event names and payloads are type-checked on each side.
 * Payloads are still validated at runtime on the server.
 *
 * Naming: "<domain>:<action>".
 */

export type JoinedRoomAck = AckResult<{ playerId: string; state: RoomState }>;

export interface StrokePoints {
  id: string;
  /** Flat coordinate list appended to the stroke: [x0, y0, x1, y1, ...]. */
  points: number[];
}

export interface ServerToClientEvents {
  /** Full room snapshot, sent whenever membership or host changes. */
  "room:state": (state: RoomState) => void;

  /** Complete canvas contents, sent to a player when they join a room. */
  "draw:sync": (strokes: Stroke[]) => void;
  "draw:start": (stroke: Stroke) => void;
  "draw:points": (batch: StrokePoints) => void;
  "draw:clear": () => void;
}

export interface ClientToServerEvents {
  "room:create": (payload: { nickname: string }, ack: (result: JoinedRoomAck) => void) => void;
  "room:join": (payload: { nickname: string; code: string }, ack: (result: JoinedRoomAck) => void) => void;
  "room:leave": () => void;

  "draw:start": (stroke: Stroke) => void;
  "draw:points": (batch: StrokePoints) => void;
  "draw:clear": () => void;
}

/** Per-socket data stored on the server (socket.data). */
export interface SocketData {
  playerId?: string;
  roomCode?: string;
}
