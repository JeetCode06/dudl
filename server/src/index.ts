import { createServer } from "node:http";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@dudl/shared";
import { config } from "./config";

// Plain Node HTTP server. Socket.IO attaches to it, so HTTP routes and
// WebSockets share one port. /health lets hosting platforms check we're alive.
const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, uptime: process.uptime() }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: config.clientOrigins },
});

io.on("connection", (socket) => {
  console.log(`[connect]    ${socket.id}`);

  socket.emit("server:hello", {
    message: "Connected to the dudl server",
    serverTime: Date.now(),
  });

  socket.on("client:ping", (ack) => {
    // Never trust the client: it could send anything instead of a callback.
    if (typeof ack !== "function") return;
    ack({ serverTime: Date.now() });
  });

  socket.on("disconnect", (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
  });
});

httpServer.listen(config.port, () => {
  console.log(`dudl server listening on http://localhost:${config.port}`);
  console.log(`allowed client origins: ${config.clientOrigins.join(", ")}`);
});
