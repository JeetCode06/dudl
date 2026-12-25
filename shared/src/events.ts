import type { ChatMessage } from "./chat";
import type { Stroke } from "./drawing";
import type { EditableSettings, GameSecret, PublicRoomSummary, Reaction } from "./game";
import type { AckResult, PlayerRole, RoomState } from "./types";

/**
 * Socket event contract. Both Server and Socket are parameterised with these
 * interfaces, so event names and payloads are type-checked on each side.
 * Payloads are still validated at runtime on the server.
 *
 * Naming: "<domain>:<action>".
 */

/**
 * Reply to create, join and rejoin. `token` is a secret that lets this player
 * reclaim their seat after a refresh or dropped connection; it is never sent
 * to anyone else.
 */
export type JoinedRoomAck = AckResult<{ playerId: string; token: string; state: RoomState }>;

export type RemovedReason = "kicked" | "replaced";

export interface StrokePoints {
  id: string;
  /** Flat coordinate list appended to the stroke: [x0, y0, x1, y1, ...]. */
  points: number[];
}

export interface ServerToClientEvents {
  /** Full room snapshot, sent whenever members, host, scores or the game change. */
  "room:state": (state: RoomState) => void;
  /** This client is no longer in the room: kicked by the host, or the seat was reclaimed from another tab. */
  "room:removed": (reason: RemovedReason) => void;

  /** Complete canvas contents, sent to a player when they join or rejoin a room. */
  "draw:sync": (strokes: Stroke[]) => void;
  "draw:start": (stroke: Stroke) => void;
  "draw:points": (batch: StrokePoints) => void;
  "draw:clear": () => void;
  /** Removes one stroke (undo). Sent to everyone, including the drawer. */
  "draw:remove": (id: string) => void;

  /** Word choices (drawer only), or the word (drawer and players who guessed it). */
  "game:secret": (secret: GameSecret) => void;

  "chat:message": (message: ChatMessage) => void;

  /** Public rooms, pushed to clients on the home screen whenever the list changes. */
  "rooms:public": (rooms: PublicRoomSummary[]) => void;
}

export interface ClientToServerEvents {
  "room:create": (payload: { nickname: string }, ack: (result: JoinedRoomAck) => void) => void;
  /** `spectate: true` joins as a spectator, which works even when the room is full of players. */
  "room:join": (
    payload: { nickname: string; code: string; spectate?: boolean },
    ack: (result: JoinedRoomAck) => void,
  ) => void;
  "room:leave": () => void;
  /** Reclaims a held seat after a refresh or reconnect. */
  "room:rejoin": (payload: { code: string; token: string }, ack: (result: JoinedRoomAck) => void) => void;
  /** Host only. */
  "room:kick": (playerId: string) => void;
  /** Host only. */
  "room:transferHost": (playerId: string) => void;
  /** Switch between playing and watching. Joining mid-game queues a turn in the current round. */
  "room:setRole": (role: PlayerRole, ack: (result: AckResult) => void) => void;

  "draw:start": (stroke: Stroke) => void;
  "draw:points": (batch: StrokePoints) => void;
  "draw:clear": () => void;
  /** Drawer only: undo their last stroke or fill. */
  "draw:undo": () => void;
  /** Drawer only: restore the last undone stroke. Arrives as draw:start for everyone. */
  "draw:redo": () => void;

  /** Host only. */
  "game:start": (ack: (result: AckResult) => void) => void;
  /** Drawer only, during the choosing phase. Index into the offered words. */
  "game:chooseWord": (index: number) => void;
  /** Host only, after the game has ended. */
  "game:returnToLobby": () => void;
  /** Rate the current drawing (anyone but the drawer, while drawing or on the reveal). null takes the rating back. */
  "game:react": (reaction: Reaction | null) => void;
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
