import { createServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config";
import { createHttpHandler } from "./http";
import { Leaderboard } from "./leaderboard";
import { openStore } from "./store";
import { broadcastRoom } from "./handlers/context";
import { registerChatHandlers } from "./handlers/chat";
import { registerDrawHandlers } from "./handlers/draw";
import { registerGameHandlers } from "./handlers/game";
import { registerRoomHandlers } from "./handlers/room";
import { enterLobby, initLobby } from "./lobby";
import { applyRateLimits } from "./security/rateLimit";
import { RoomManager } from "./rooms";
import type { GameServer } from "./types";

const store = await openStore({ databaseUrl: config.databaseUrl, sqlitePath: config.sqlitePath });
const leaderboard = new Leaderboard(store);
console.log(`game history storage: ${store.kind}`);

const httpServer = createServer(
  createHttpHandler({
    clientOrigins: config.clientOrigins,
    leaderboard,
    stats: () => ({ rooms: rooms.size, storage: store.kind }),
  }),
);

const io: GameServer = new Server(httpServer, {
  cors: { origin: config.clientOrigins },
  maxHttpBufferSize: 64 * 1024,
});

// Each room's game reaches the network only through these hooks.
const rooms: RoomManager = new RoomManager((code) => ({
  onStateChanged() {
    const room = rooms.get(code);
    if (room) broadcastRoom(io, rooms, room);
  },
  onSecret(playerId, secret) {
    const socketId = rooms.get(code)?.players.get(playerId)?.socketId;
    if (socketId) io.to(socketId).emit("game:secret", secret);
  },
  onCanvasCleared() {
    rooms.get(code)?.canvas.clear();
    io.to(code).emit("draw:clear");
  },
  onChatMessage(message) {
    io.to(code).emit("chat:message", message);
  },
  onGameOver(standings, reason, rounds) {
    leaderboard
      .recordGame(code, rounds, standings, reason)
      .catch((err: unknown) => console.error("[db] could not save game:", err));
  },
}));

initLobby(io, rooms);

io.on("connection", (socket) => {
  console.log(`[connect]    ${socket.id}`);
  applyRateLimits(socket, config.rateLimitScale);
  enterLobby(socket);
  registerRoomHandlers(io, socket, rooms);
  registerDrawHandlers(io, socket, rooms);
  registerGameHandlers(io, socket, rooms);
  registerChatHandlers(io, socket, rooms);
  socket.on("disconnect", (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
  });
});

httpServer.listen(config.port, () => {
  console.log(`dudl server listening on http://localhost:${config.port}`);
  console.log(`allowed client origins: ${config.clientOrigins.join(", ")}`);
});

// Hosts stop the process with SIGTERM on redeploy: close connections and the database cleanly.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    console.log(`${signal} received, shutting down`);
    void io.close();
    void store.close().finally(() => process.exit(0));
  });
}
