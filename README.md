# dudl

A real-time multiplayer drawing and guessing game: one player draws a secret word, everyone else races to guess it in chat. Built for the GDSC NIT Calicut web development induction (Problem 5).

**Play:** https://dudl.satrajitmondal06.workers.dev (the server sleeps when idle, so the first visit can take up to a minute)

## Features

- **Rooms:** create a room or join with a 6-character code or invite link; any number of rooms run independently.
- **Real-time drawing:** colours, brush sizes, eraser and clear, with mouse or touch. Strokes are sent in 40 ms batches and late joiners receive the drawing so far.
- **Turns:** every player draws once per round and picks one of three words; everyone else sees only blanks.
- **Server-run game:** the server owns the word, timer, scores and turn order. The secret word is never sent to guessers.
- **Guessing chat:** correct guesses are hidden, near misses get a private hint, and players who know the word can only talk to each other. See [`docs/scoring.md`](docs/scoring.md).
- **Scoring:** earlier guesses earn more; the drawer earns a share based on how many guessed.
- **Settings and results:** the host chooses rounds and draw time; the game ends with a podium, final standings and a play-again option.
- **Resilience:** the turn moves on if the drawer leaves, host passes to the next player, and invalid messages are ignored without crashing the server.
- **Spectators:** join any room just to watch, even when it is full of players. Spectators see the drawing and chat live, never learn the word, and can switch to playing (or back) at any time.
- **Global leaderboard:** every completed game is saved to a database; the home screen shows the all-time top players (`GET /api/leaderboard`).
- **Sound and motion:** synthesised sound effects (no audio files) with a mute button, and light animations that switch off for people who prefer reduced motion.
- **Game look:** a bright cartoon theme with a doodle background, chunky buttons and a generated face for every player (made from their nickname, so no images are stored). Fonts are bundled with the site, so no requests go to third-party font servers.
- **Safety:** per-player rate limits, a profanity filter for nicknames, chat and custom words, and validation of every message. See [`docs/security.md`](docs/security.md).
- **Responsive:** three-column layout on desktop, stacked on tablets and phones.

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
Browser ──HTTPS──▶ Cloudflare Workers static assets (client, global CDN)
   │
   └──WebSocket──▶ Render web service, Singapore (Node + Socket.IO)
                        │
                        └──TLS──▶ Neon PostgreSQL (leaderboard)
```

| Part | Host | Settings |
| --- | --- | --- |
| Server | [Render](https://render.com), free web service | Defined in [`render.yaml`](render.yaml): build `npm ci && npm run build -w server`, start `npm start -w server`, health check `/health`. Set `CLIENT_ORIGIN` and `DATABASE_URL` in the dashboard |
| Database | [Neon](https://neon.com), free plan | Copy the connection string into Render's `DATABASE_URL`. Tables are created on first start |
| Client | [Cloudflare Workers](https://workers.cloudflare.com) (static assets, no server code) | Defined in [`wrangler.jsonc`](wrangler.jsonc): builds the client with `VITE_SERVER_URL` set to the Render URL and uploads `client/dist` |

Node 22 is pinned for both builds in [`.nvmrc`](.nvmrc).

Render's free plan stops the server after 15 minutes without traffic; the next visit waits about a minute while it starts, and the page explains this. To keep it awake (for example during evaluation), add a repository variable `SERVER_URL` with the Render URL: the [`keep-awake`](.github/workflows/keep-awake.yml) workflow then pings it every 10 minutes. Restarting the server ends any games in progress; the leaderboard is kept in the database.
