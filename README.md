# dudl

A real-time multiplayer drawing and guessing game: one player draws a secret word, everyone else races to guess it in chat. Built for the GDSC NIT Calicut web development induction (Problem 5).

> Work in progress. See [`docs/DEVLOG.md`](docs/DEVLOG.md) for the build log and design decisions.

## Stack

| Part | Tech | Why |
| --- | --- | --- |
| Server | Node.js, TypeScript, Socket.IO | WebSockets with rooms, acknowledgements and automatic reconnection built in |
| Client | Vite, vanilla TypeScript, HTML Canvas | No framework needed for one canvas and a few panels; fast dev server |
| Shared | `@dudl/shared` workspace package | One typed event contract used by both sides |

## Project structure

```
dudl/
├── shared/   # socket event types + constants used by both sides
├── server/   # game server (source of truth for all game state)
├── client/   # browser app (canvas, chat, lobby UI)
└── docs/     # devlog, event reference, scoring formula
```

## Running locally

Requires Node.js 20.19+ (22 LTS recommended).

```bash
npm install                                   # installs all three workspaces
cp server/.env.example server/.env            # Windows: copy server\.env.example server\.env
cp client/.env.example client/.env            # Windows: copy client\.env.example client\.env
npm run dev                                   # starts server (:3001) and client (:5173)
```

Open http://localhost:5173.

| Script | What it does |
| --- | --- |
| `npm run dev` | Server with auto-restart + Vite dev server |
| `npm run typecheck` | Type-checks server and client |
| `npm run build` | Production builds (`server/dist`, `client/dist`) |
| `npm start -w server` | Runs the built server |

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `PORT` | server | Port for HTTP + WebSockets (default `3001`) |
| `CLIENT_ORIGIN` | server | Allowed client origin(s) for CORS, comma-separated |
| `VITE_SERVER_URL` | client | URL of the game server (public; never put secrets in `VITE_` vars) |
