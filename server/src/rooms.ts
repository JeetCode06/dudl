import { randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  MAX_PLAYERS_PER_ROOM,
  MAX_SPECTATORS_PER_ROOM,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type PlayerRole,
  type PublicRoomSummary,
  type RoomState,
} from "@dudl/shared";
import { CanvasState } from "./canvas";
import { Game, type GameHooks } from "./game/game";

export interface Player {
  id: string;
  /** Empty while the player is disconnected. */
  socketId: string;
  nickname: string;
  role: PlayerRole;
  score: number;
  joinedAt: number;
  /** Secret used to reclaim this seat after a reconnect. Never broadcast. */
  token: string;
  connected: boolean;
  /** Removes the player if they do not reconnect in time. */
  graceTimer: ReturnType<typeof setTimeout> | null;
}

export interface Room {
  code: string;
  hostId: string;
  /** Keyed by player id. Map preserves insertion order, which is join order. */
  players: Map<string, Player>;
  canvas: CanvasState;
  game: Game;
  createdAt: number;
}

export type JoinResult = { ok: true; room: Room; player: Player } | { ok: false; error: string };

export type ReconnectResult =
  | { ok: true; room: Room; player: Player; previousSocketId: string }
  | { ok: false; error: string };

/** Creates the hooks a room's game uses to reach the network layer. */
export type GameHooksFactory = (roomCode: string) => GameHooks;

/** In-memory registry of all active rooms. Single source of truth for room membership. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly createHooks: GameHooksFactory) {}

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  get size(): number {
    return this.rooms.size;
  }

  create(socketId: string, nickname: string): { room: Room; player: Player } {
    const player = this.createPlayer(socketId, nickname);
    const code = this.generateCode();
    const players = new Map([[player.id, player]]);
    const room: Room = {
      code,
      hostId: player.id,
      players,
      canvas: new CanvasState(),
      game: new Game(players, this.createHooks(code)),
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return { room, player };
  }

  join(code: string, socketId: string, nickname: string, role: PlayerRole = "player"): JoinResult {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: "Room not found. Check the code and try again." };
    const full = roomFullError(room, role);
    if (full) return { ok: false, error: full };

    const taken = [...room.players.values()].some(
      (p) => p.nickname.toLowerCase() === nickname.toLowerCase(),
    );
    if (taken) return { ok: false, error: "That nickname is already taken in this room." };

    const player = this.createPlayer(socketId, nickname, role);
    room.players.set(player.id, player);
    if (role === "player") room.game.playerJoined(player.id);
    return { ok: true, room, player };
  }

  /**
   * Switches a member between playing and watching. Returns an error message,
   * or null on success (including when the role is unchanged).
   */
  setRole(room: Room, playerId: string, role: PlayerRole): string | null {
    const player = room.players.get(playerId);
    if (!player) return "You are not in this room.";
    if (player.role === role) return null;
    const full = roomFullError(room, role);
    if (full) return full;

    player.role = role;
    if (role === "player") room.game.playerJoined(playerId);
    else room.game.playerLeft(playerId);
    return null;
  }

  /**
   * Removes a player. Transfers host to the longest-standing remaining player
   * if needed, and deletes the room when it becomes empty.
   * Returns the room if it still exists, otherwise undefined.
   */
  leave(code: string, playerId: string): Room | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;

    const player = room.players.get(playerId);
    if (player?.graceTimer) clearTimeout(player.graceTimer);
    room.players.delete(playerId);

    if (room.players.size === 0) {
      room.game.dispose();
      this.rooms.delete(code);
      return undefined;
    }

    if (room.hostId === playerId) this.reassignHost(room, playerId);
    room.game.playerLeft(playerId);
    return room;
  }

  /**
   * Marks a player as disconnected but keeps their seat and score for
   * `graceMs`. If they have not reconnected by then, `onExpire` runs (it should
   * remove them with leave()). The host role passes to a connected player
   * straight away so the room is never stuck waiting for an absent host.
   */
  disconnect(code: string, playerId: string, graceMs: number, onExpire: () => void): Room | undefined {
    const room = this.rooms.get(code);
    const player = room?.players.get(playerId);
    if (!room || !player) return undefined;

    player.connected = false;
    player.socketId = "";
    if (player.graceTimer) clearTimeout(player.graceTimer);
    player.graceTimer = setTimeout(() => {
      player.graceTimer = null;
      onExpire();
    }, graceMs);

    if (room.hostId === playerId) this.reassignHost(room, playerId);
    room.game.playerDisconnected(playerId);
    return room;
  }

  /** Gives a held seat back to a player who presents its token. */
  reconnect(code: string, token: string, socketId: string): ReconnectResult {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: "That room no longer exists." };
    const player = [...room.players.values()].find((p) => p.token === token);
    if (!player) return { ok: false, error: "Your seat in that room has expired." };

    if (player.graceTimer) clearTimeout(player.graceTimer);
    player.graceTimer = null;
    const previousSocketId = player.socketId;
    player.socketId = socketId;
    player.connected = true;
    return { ok: true, room, player, previousSocketId };
  }

  /** Makes another player host. Only connected players can become host. */
  transferHost(room: Room, playerId: string): boolean {
    const target = room.players.get(playerId);
    if (!target || !target.connected || room.hostId === playerId) return false;
    room.hostId = playerId;
    return true;
  }

  /**
   * Picks the longest-standing connected player, then a connected spectator,
   * then anyone (if everybody is offline).
   */
  private reassignHost(room: Room, previousHostId: string): void {
    const others = [...room.players.values()].filter((p) => p.id !== previousHostId);
    const next =
      others.find((p) => p.connected && p.role === "player") ?? others.find((p) => p.connected) ?? others[0];
    if (next) room.hostId = next.id;
  }

  /** Public rooms that someone can still join or watch, most players first, for the home screen. */
  listPublic(limit = 30): PublicRoomSummary[] {
    return [...this.rooms.values()]
      .filter(
        (room) =>
          room.game.settings.isPublic &&
          (countRole(room, "player") < MAX_PLAYERS_PER_ROOM || countRole(room, "spectator") < MAX_SPECTATORS_PER_ROOM),
      )
      .sort((a, b) => countRole(b, "player") - countRole(a, "player") || a.createdAt - b.createdAt)
      .slice(0, limit)
      .map((room) => {
        const game = room.game.toState();
        return {
          code: room.code,
          hostName: room.players.get(room.hostId)?.nickname ?? "",
          playerCount: countRole(room, "player"),
          maxPlayers: MAX_PLAYERS_PER_ROOM,
          spectatorCount: countRole(room, "spectator"),
          maxSpectators: MAX_SPECTATORS_PER_ROOM,
          phase: game.phase,
          round: game.round,
          totalRounds: game.totalRounds,
        };
      });
  }

  /** Only the current drawer may draw, and only during the drawing phase. */
  canDraw(room: Room, playerId: string): boolean {
    return room.game.canDraw(playerId);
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
        role: p.role,
        connected: p.connected,
      })),
      game: room.game.toState(),
    };
  }

  private createPlayer(socketId: string, nickname: string, role: PlayerRole = "player"): Player {
    return {
      id: randomUUID(),
      socketId,
      nickname,
      role,
      score: 0,
      joinedAt: Date.now(),
      token: randomBytes(18).toString("base64url"),
      connected: true,
      graceTimer: null,
    };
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

export function countRole(room: Room, role: PlayerRole): number {
  let count = 0;
  for (const player of room.players.values()) if (player.role === role) count += 1;
  return count;
}

function roomFullError(room: Room, role: PlayerRole): string | null {
  if (role === "player" && countRole(room, "player") >= MAX_PLAYERS_PER_ROOM) {
    return "This room is full. You can still watch.";
  }
  if (role === "spectator" && countRole(room, "spectator") >= MAX_SPECTATORS_PER_ROOM) {
    return "This room has the maximum number of spectators.";
  }
  return null;
}
