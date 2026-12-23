import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@dudl/shared";

/** Without a trailing slash, so paths can be appended safely. */
export const SERVER_URL = (import.meta.env.VITE_SERVER_URL ?? "http://localhost:3001").replace(/\/+$/, "");

export type GameClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const socket: GameClientSocket = io(SERVER_URL);

if (import.meta.env.DEV) {
  // Exposed for manual testing from the browser console.
  (window as unknown as { socket: GameClientSocket }).socket = socket;
}
