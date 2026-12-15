import type { GameState } from "./game";

/** Player data that is safe to send to every client in the room. */
export interface PlayerPublic {
  id: string;
  nickname: string;
  score: number;
  isHost: boolean;
  /** False while the player is disconnected but their seat is being held for them. */
  connected: boolean;
}

/** Snapshot of a room as seen by its members. */
export interface RoomState {
  code: string;
  hostId: string;
  players: PlayerPublic[];
  game: GameState;
}

/** Standard acknowledgement shape for request/response events. */
export type AckResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };
