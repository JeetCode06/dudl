# Devlog

Build log for dudl: what was done in each step, the decisions behind it, and problems hit along the way. GDSC asks for this, and it doubles as interview prep. Keep each entry short and honest.

---

## Step 1: Project setup (2026-12-14)

**What:** npm-workspaces monorepo with three packages (`shared`, `server`, `client`), strict TypeScript, and a hello-world Socket.IO connection with a ping/pong round-trip check.

**Decisions**

- **Monorepo with a `shared` package.** The client and server must agree on every event name and payload. Putting the event interfaces in one package and passing them as Socket.IO generics means a typo or wrong payload becomes a compile error on both sides.
- **Socket.IO over raw `ws`.** Rooms, acknowledgements (request/response over a socket), and automatic reconnection come built in. Rooms map directly onto game rooms. Socket.IO still uses a WebSocket transport, so it meets the "no polling" requirement.
- **Vanilla TypeScript + Vite, no framework.** The UI is one canvas plus a few panels; the hard parts are networking and game state, not component trees.
- **`tsx` for dev, `tsup` for production.** `tsx` runs TypeScript directly with watch mode. `tsup` bundles the server (including the TS source of `@dudl/shared`) into one JS file for deployment.
- **Config through environment variables**, with committed `.env.example` files and the real `.env` files git-ignored.
- **`/health` endpoint** so a hosting platform can check the server is up.

**Notes / problems**

- _(write your own here: anything that confused you, errors you hit, things you'd do differently)_

---

<!-- Template for the next entries:

## Step N: <title> (YYYY-MM-DD)

**What:**

**Decisions**
-

**Notes / problems**
-

-->
