import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@dudl/shared";

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "http://localhost:3001";

/**
 * One shared, typed socket for the whole app. Import it wherever you need it.
 * Note the generics are flipped compared to the server: here we LISTEN to
 * ServerToClientEvents and EMIT ClientToServerEvents.
 */
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(SERVER_URL);
