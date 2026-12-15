import type { ChatMessage } from "./chat";
import type { Stroke } from "./drawing";
import type { EditableSettings, GameSecret, PublicRoomSummary } from "./game";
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

  /** Word choices or the chosen word, sent only to the current drawer. */
  "game:secret": (secret: GameSecret) => void;

  "chat:message": (message: ChatMessage) => void;

  /** Public rooms, pushed to clients on the home screen whenever the list changes. */
  "rooms:public": (rooms: PublicRoomSummary[]) => void;
}

export interface ClientToServerEvents {
  "room:create": (payload: { nickname: string }, ack: (result: JoinedRoomAck) => void) => void;
  "room:join": (payload: { nickname: string; code: string }, ack: (result: JoinedRoomAck) => void) => void;
  "room:leave": () => void;

  "draw:start": (stroke: Stroke) => void;
  "draw:points": (batch: StrokePoints) => void;
  "draw:clear": () => void;

  /** Host only. */
  "game:start": (ack: (result: AckResult) => void) => void;
  /** Drawer only, during the choosing phase. Index into the offered words. */
  "game:chooseWord": (index: number) => void;
  /** Host only, after the game has ended. */
  "game:returnToLobby": () => void;
  /** Host only, while no game is running. Unknown or invalid values are ignored. */
  "game:updateSettings": (settings: Partial<EditableSettings>) => void;
  /** Host only, while no game is running. Comma- or newline-separated words; empty text clears the list. */
  "game:setCustomWords": (
    text: string,
    ack: (result: AckResult<{ count: number; invalid: string[] }>) => void,
  ) => void;

  /** A chat message. During drawing, guessers' messages are checked as guesses. */
  "chat:send": (text: string) => void;
}

/** Per-socket data stored on the server (socket.data). */
export interface SocketData {
  playerId?: string;
  roomCode?: string;
}
