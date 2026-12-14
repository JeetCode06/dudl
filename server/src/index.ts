import { createServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config";
import { registerDrawHandlers } from "./handlers/draw";
import { registerRoomHandlers } from "./handlers/room";
import { RoomManager } from "./rooms";
import type { GameServer } from "./types";

const rooms = new RoomManager();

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

io.on("connection", (socket) => {
  console.log(`[connect]    ${socket.id}`);
  registerRoomHandlers(io, socket, rooms);
  registerDrawHandlers(io, socket, rooms);
  socket.on("disconnect", (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
  });
});

httpServer.listen(config.port, () => {
  console.log(`dudl server listening on http://localhost:${config.port}`);
  console.log(`allowed client origins: ${config.clientOrigins.join(", ")}`);
});
