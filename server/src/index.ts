import { createServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config";
import { broadcastRoom } from "./handlers/context";
import { registerChatHandlers } from "./handlers/chat";
import { registerDrawHandlers } from "./handlers/draw";
import { registerGameHandlers } from "./handlers/game";
import { registerRoomHandlers } from "./handlers/room";
import { enterLobby, initLobby } from "./lobby";
import { applyRateLimits } from "./security/rateLimit";
import { RoomManager } from "./rooms";
import type { GameServer } from "./types";

const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, uptime: process.uptime(), rooms: rooms.size }));
    return;
  }
  res.writeHead(404);
  res.end();
});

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
