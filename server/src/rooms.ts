import { randomInt, randomUUID } from "node:crypto";
import {
  MAX_PLAYERS_PER_ROOM,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type RoomState,
} from "@dudl/shared";
import { CanvasState } from "./canvas";

export interface Player {
  id: string;
  socketId: string;
  nickname: string;
  score: number;
  joinedAt: number;
}

export interface Room {
  code: string;
  hostId: string;
  /** Keyed by player id. Map preserves insertion order, which is join order. */
  players: Map<string, Player>;
  canvas: CanvasState;
  createdAt: number;
}

export type JoinResult = { ok: true; room: Room; player: Player } | { ok: false; error: string };

/** In-memory registry of all active rooms. Single source of truth for room membership. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  get size(): number {
    return this.rooms.size;
  }

  create(socketId: string, nickname: string): { room: Room; player: Player } {
    const player = this.createPlayer(socketId, nickname);
    const room: Room = {
      code: this.generateCode(),
      hostId: player.id,
      players: new Map([[player.id, player]]),
      canvas: new CanvasState(),
      createdAt: Date.now(),
    };
    this.rooms.set(room.code, room);
    return { room, player };
  }

  join(code: string, socketId: string, nickname: string): JoinResult {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: "Room not found. Check the code and try again." };
    if (room.players.size >= MAX_PLAYERS_PER_ROOM) return { ok: false, error: "This room is full." };

    const taken = [...room.players.values()].some(
      (p) => p.nickname.toLowerCase() === nickname.toLowerCase(),
    );
    if (taken) return { ok: false, error: "That nickname is already taken in this room." };

    const player = this.createPlayer(socketId, nickname);
    room.players.set(player.id, player);
    return { ok: true, room, player };
  }

  /**
   * Removes a player. Transfers host to the longest-standing remaining player
   * if needed, and deletes the room when it becomes empty.
   * Returns the room if it still exists, otherwise undefined.
   */
  leave(code: string, playerId: string): Room | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;

    room.players.delete(playerId);

    if (room.players.size === 0) {
      this.rooms.delete(code);
      return undefined;
    }

    if (room.hostId === playerId) {
      const nextHost = room.players.values().next().value;
      if (nextHost) room.hostId = nextHost.id;
    }
    return room;
  }

  /** Whether a player may draw. Any member may draw until turn-based play is implemented. */
  canDraw(room: Room, playerId: string): boolean {
    return room.players.has(playerId);
  }

  toState(room: Room): RoomState {
    return {
      code: room.code,
      hostId: room.hostId,
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        nickname: p.nickname,
        score: p.score,
        isHost: p.id === room.hostId,
      })),
    };
  }

  private createPlayer(socketId: string, nickname: string): Player {
    return { id: randomUUID(), socketId, nickname, score: 0, joinedAt: Date.now() };
  }

  private generateCode(): string {
    // 31^6 ≈ 887M combinations, so collisions are rare; retry until unique.
    for (;;) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }
}
