/**
 * The socket event contract between client and server.
 *
 * Socket.IO lets us pass these interfaces as generics:
 *   server: new Server<ClientToServerEvents, ServerToClientEvents>()
 *   client: io() as Socket<ServerToClientEvents, ClientToServerEvents>
 * After that, emitting an unknown event or the wrong payload shape is a
 * compile error on BOTH sides. Every new event gets added here first.
 *
 * Naming convention: "<domain>:<action>", e.g. "room:join", "draw:stroke".
 *
 * Remember: types only exist at compile time. A malicious client can still
 * send anything, so the server must validate every payload at runtime.
 */

/** Events the server sends to clients. */
export interface ServerToClientEvents {
  "server:hello": (payload: { message: string; serverTime: number }) => void;
}

/** Events clients send to the server. */
export interface ClientToServerEvents {
  /** Health check with an acknowledgement callback (measures round-trip time). */
  "client:ping": (ack: (payload: { serverTime: number }) => void) => void;
}
