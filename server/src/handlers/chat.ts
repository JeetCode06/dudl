import { censorProfanity, sanitizeChatText, type ChatMessage } from "@dudl/shared";
import { nextMessageId, systemMessage } from "../chat";
import type { RoomManager } from "../rooms";
import type { GameServer, GameSocket } from "../types";
import { broadcastRoom, currentRoom } from "./context";
import { safe } from "./safe";

/**
 * Routes chat messages. The game decides how each message is treated so the
 * secret word never reaches players who have not guessed it:
 *
 * - correct guesses are never echoed; the game announces them instead;
 * - messages that contain the answer are shown only to their sender;
 * - the drawer and players who already guessed can only talk to each other;
 * - spectators cannot guess, and never learn the word.
 */
export function registerChatHandlers(io: GameServer, socket: GameSocket, rooms: RoomManager): void {
  socket.on(
    "chat:send",
    safe("chat:send", (raw: unknown) => {
      const ctx = currentRoom(socket, rooms);
      if (!ctx) return;
      const text = sanitizeChatText(raw);
      if (!text) return;

      const { room, playerId } = ctx;
      const player = room.players.get(playerId);
      if (!player) return;

      // Guesses are checked against the original text; others see a censored copy.
      const shown = censorProfanity(text);
      const playerMessage = (scope: "all" | "guessed"): ChatMessage => ({
        id: nextMessageId(),
        kind: "player",
        playerId,
        nickname: player.nickname,
        text: shown,
        scope,
      });

      // Captured before submitGuess, which may end the turn.
      const knowers = room.game.playersWhoKnowWord();
      const outcome = room.game.submitGuess(playerId, text);

      switch (outcome.kind) {
        case "chat":
        case "wrong":
          io.to(room.code).emit("chat:message", playerMessage("all"));
          break;

        case "close":
          io.to(room.code).emit("chat:message", playerMessage("all"));
          socket.emit("chat:message", { id: nextMessageId(), kind: "close", text: `"${shown}" is close!` });
          break;

        case "hidden":
          // Looks sent to the sender, but nobody else receives it.
          socket.emit("chat:message", playerMessage("all"));
          if (player.role === "spectator") {
            socket.emit("chat:message", systemMessage("Spectators can't guess, so only you can see that message.", "info"));
          }
          break;

        case "knowsWord": {
          const socketIds = knowers.flatMap((id) => room.players.get(id)?.socketId || []);
          if (socketIds.length > 0) io.to(socketIds).emit("chat:message", playerMessage("guessed"));
          break;
        }

        case "correct":
          broadcastRoom(io, rooms, room);
          break;
      }
    }),
  );
}
