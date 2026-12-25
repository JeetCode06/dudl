# dudl

A real-time multiplayer drawing and guessing game: one player draws a secret word, everyone else races to guess it in chat. Built for the GDSC NIT Calicut web development induction (Problem 5).

**Play:** https://playdudl.me (the server sleeps when idle, so the first visit can take up to a minute)

## Features

**Playing**
- **Rooms:** create a room, or join with a 6-character code or invite link. Rooms can be private (code only) or public (listed on the home screen). Up to 12 players and 20 spectators each.
- **Turns:** everyone draws once per round and picks one of three words; the others see only blanks, with optional hint letters revealed over time.
- **Guessing chat:** correct guesses are hidden and announced, near misses get a private "close!" hint, and players who already know the word can only talk to each other.
- **Scoring:** earlier guesses earn more; the drawer earns a share based on how many guessed. See [`docs/scoring.md`](docs/scoring.md).
- **Settings:** the host picks rounds, draw time, hints, word difficulty (start easy, medium or hard; words get harder every round) and the word list (built-in, their own custom words, or both).
- **Ratings:** everyone but the drawer can give the drawing a 👍 or 👎 while it is drawn and on the reveal. The drawer sees the counts live, with a soft chime for each like.
- **Results:** a podium and final standings, then play again. Every completed game counts towards the all-time **leaderboard** on the home screen.
- **Spectators:** watch any room, even a full one. Spectators never learn the word and can switch to playing at any time.

**Drawing**
- Colours, custom colour, brush sizes, eraser, fill, undo/redo and clear, with mouse, pen or touch.
- Strokes stream live in 40 ms batches; anyone joining mid-turn receives the drawing so far.
- Save any drawing as a PNG.

**Reliability and safety**
- **Server-run game:** the server owns the word, timer, scores and turn order. The word only ever goes to the drawer and to players who have guessed it.
- **Reconnecting:** a refresh or dropped connection keeps your seat and score for 30 seconds. If the drawer leaves, the turn moves on; if the host leaves, the role passes on. The host can also kick players or hand over the role.
- **Protection:** per-player rate limits, a profanity filter for nicknames, chat and custom words, and validation of every message. See [`docs/security.md`](docs/security.md).

**Look and feel**
- A bright cartoon theme with a generated face for every player (made from their nickname, so no images are stored).
- Synthesised sound effects with a mute button, and animations that switch off for people who prefer reduced motion.
- Works on desktop, tablet and phone. Fonts are bundled, so no third-party requests.

## Stack

| Part | Tech | Why |
| --- | --- | --- |
| Server | Node.js, TypeScript, Socket.IO | WebSockets with rooms, acknowledgements and automatic reconnection built in |
| Client | Vite, vanilla TypeScript, HTML Canvas | No framework needed for one canvas and a few panels; fast dev server |
| Shared | `@dudl/shared` workspace package | One typed event contract used by both sides |
| Database | PostgreSQL in production, SQLite locally | Postgres survives redeploys on hosts with temporary disks; SQLite (built into Node) needs no setup |

## Project structure

```
dudl/
├── shared/   # socket event types + constants used by both sides
├── server/   # game server (source of truth for all game state)
├── client/   # browser app (canvas, chat, lobby UI)
└── docs/     # api.md (events + HTTP), scoring.md, security.md, DEVLOG.md (build log)
```

## Running locally

Requires Node.js 22.13 or newer (it includes the built-in SQLite module used for the local leaderboard).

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
| `npm test` | Runs the server's unit tests (game engine, rooms, storage, rate limits, filter) |
| `npm run typecheck` | Type-checks server and client |
| `npm run build` | Production builds (`server/dist`, `client/dist`) |
| `npm start -w server` | Runs the built server |

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `PORT` | server | Port for HTTP + WebSockets (default `3001`) |
| `CLIENT_ORIGIN` | server | Allowed client origin(s) for CORS, comma-separated |
| `DATABASE_URL` | server | PostgreSQL connection string. If unset, a local SQLite file is used |
| `SQLITE_PATH` | server | SQLite file location (default `server/data/dudl.sqlite`, git-ignored) |
| `VITE_SERVER_URL` | client | URL of the game server (public; never put secrets in `VITE_` vars) |

## Leaderboard

A game is saved when it finishes normally with at least two players. Players are grouped by nickname (ignoring case) and ranked by total points.

```http
GET /api/leaderboard?limit=10
```

```json
{
  "entries": [
    { "rank": 1, "nickname": "Satrajit", "gamesPlayed": 4, "wins": 3, "totalScore": 4210, "bestScore": 1450 }
  ]
}
```

`limit` is 1–50 (default 10). Only `GET` is accepted; games are recorded by the server itself, never through the API.

## API

Every Socket.IO event and HTTP endpoint, with payloads, is documented in [`docs/api.md`](docs/api.md).

## Deployment

```
Browser ──HTTPS──▶ playdudl.me: Cloudflare Workers static assets (client, global CDN)
   │
   └──WebSocket──▶ Render web service, Singapore (Node + Socket.IO)
                        │
                        └──TLS──▶ Neon PostgreSQL (leaderboard)
```

| Part | Host | Settings |
| --- | --- | --- |
| Server | [Render](https://render.com), free web service | Defined in [`render.yaml`](render.yaml): build `npm ci && npm run build -w server`, start `npm start -w server`, health check `/health`. Set `CLIENT_ORIGIN` and `DATABASE_URL` in the dashboard |
| Database | [Neon](https://neon.com), free plan | Copy the connection string into Render's `DATABASE_URL`. Tables are created on first start |
| Client | [Cloudflare Workers](https://workers.cloudflare.com) (static assets plus a small script) | Defined in [`wrangler.jsonc`](wrangler.jsonc): builds the client with `VITE_SERVER_URL` set to the Render URL and uploads `client/dist`. [`worker/index.ts`](worker/index.ts) serves the files and runs the keep-awake ping |
| Domain | `playdudl.me` (Namecheap, via the GitHub Student Pack) | DNS on Cloudflare; the domain and `www` are attached to the Worker. Both are listed in the server's `CLIENT_ORIGIN` |

Node 22 is pinned for both builds in [`.nvmrc`](.nvmrc).

Render's free plan stops the server after 15 minutes without traffic; the next visit waits about a minute while it starts, and the page explains this. To avoid that, the Worker has a cron trigger that requests `/health` every 10 minutes from 06:30 to 01:30 India time (about 590 of Render's 750 free hours a month); overnight the server sleeps. Restarting the server ends any games in progress; the leaderboard is kept in the database.
