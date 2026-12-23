# Security and fair play

dudl has no accounts and anyone can open the browser console and send any message to the server. Everything below follows from one rule: **the server never trusts the client.**

## The server is the source of truth

| What | Where it lives | Why |
| --- | --- | --- |
| Secret word and word list | Server only (`server/src/game/words.ts`) | Anything sent to a browser can be read in DevTools |
| Timer | Server `setTimeout` per phase | Clients only display the countdown; editing it changes nothing |
| Scores | Server, computed when a guess is checked | Time left is measured on the server |
| Turn order, drawer, room membership | `RoomManager` and `Game` | Clients receive snapshots (`room:state`) |
| The drawing | `CanvasState` | Late joiners and undo/redo use the server's copy |

**Private information** is sent only to the socket that may see it (`io.to(socketId)`): word choices and the word go to the drawer, and the word goes to players who have guessed it. The public state carries a mask (`___ _____`) and, with hints, only the revealed letters.

## Input validation

Every handler treats incoming data as `unknown` and checks it before use. Invalid messages are ignored without a reply, and every handler is wrapped in `safe()` so an unexpected error is logged instead of crashing the server for everyone.

- **Nicknames:** trimmed, 1–20 characters, no control characters, no profanity.
- **Room codes:** exactly 6 characters from a fixed alphabet.
- **Drawing:** stroke ids must match a pattern and be new; colours must be `#rrggbb`; sizes and tools must be from fixed lists; every coordinate must be a finite number inside the 800 × 600 canvas; at most 128 points per message. A fill is exactly one point.
- **Ownership:** players can only extend, undo or redo their own strokes, and only the current drawer may draw.
- **Settings:** only known keys with values from fixed option lists; host only; never during a game.
- **Custom words:** letters, digits, single spaces or hyphens, max 30 characters, max 500 words, profanity rejected.
- **Chat:** control characters removed, whitespace collapsed, max 100 characters.
- **Messages:** Socket.IO rejects any single message over 64 KB (`maxHttpBufferSize`).

## Memory limits

So that one client cannot make the server run out of memory: 500 points per stroke, 5,000 strokes and 100,000 points per room, 12 players and 20 spectators per room, 50 redo steps.

## Rate limiting (`server/src/security/rateLimit.ts`)

Each connection has a **token bucket** per kind of action. A bucket holds a few tokens for bursts and refills at a steady rate; each event uses one token, and with none left the event is dropped before it reaches a handler.

| Category | Events | Burst | Sustained |
| --- | --- | --- | --- |
| Chat | `chat:send` | 5 | 1 per second |
| Drawing | `draw:start`, `draw:points` | 120 | 60 per second |
| Drawing tools | undo, redo, clear | 10 | 4 per second |
| Room | create, join, rejoin, leave, kick, host transfer, switch role | 6 | 1 every 2 seconds |
| Game | start, choose word, settings, custom words | 10 | 2 per second |
| Everything | any event | 200 | 100 per second |

- Normal play never reaches these limits: the client sends drawing updates at most 25 times a second.
- A refused event that expected a reply is answered with "You're doing that too quickly" instead of leaving the client waiting.
- A player who is chat-limited sees a private "slow down" notice (at most once every 3 seconds).
- A connection refused more than 150 times within 10 seconds is disconnected.
- `RATE_LIMIT_SCALE` multiplies every limit. It stays at 1 in production; automated tests raise it to send bursts of test traffic.

## Profanity filter (`shared/src/profanity.ts`)

Used for nicknames (rejected), chat (bad words replaced by `*`) and custom words (skipped). It lives in `shared`, so the browser gives instant feedback with exactly the same rules the server enforces.

- **Whole-word matching** avoids flagging innocent words that contain a bad one ("class", "assess", "Scunthorpe").
- **Disguises handled:** capitals and accents, look-alike characters (`sh1t`, `a$$`), common endings (`bitches`), letters spelled out with spaces or dots (`f u c k`).
- **Stretched letters** (`fuuuck`, `asss`) are only considered when a letter repeats three or more times, so normal double letters ("assess", "shiitake") are never mistaken for them.
- A few roots that almost never appear inside normal words ("fuck", "shit", "bitch") are matched anywhere inside a word.
- Guesses are checked against the original text; only the copy shown to others is censored.

No word list catches everything. The goal is to stop casual abuse without blocking normal conversation.

## Spectators

- Spectators are never sent the word, not even after the turn has started, and their guesses never score. Otherwise a player could open a second tab as a spectator to read the answer.
- A spectator's message that contains the answer is shown only to them (with a note explaining why), so watching cannot be used to spoil the round.
- Spectators cannot draw: drawing is allowed only for the current drawer.
- Switching from playing to watching and back cannot earn a second turn in the same round.
- Spectators have their own cap (20 per room) so watchers never take player seats.

## Database

- Every query uses parameters (`$1`, `?`), never text pasted into SQL, so a nickname like `x'); DROP TABLE games;--` is stored as an ordinary name (covered by a test).
- Games are written by the server when a game ends; the HTTP API is read-only (`GET` only) and `limit` is clamped to 1–50.
- Each game is saved in a transaction: either all of its results are stored or none are.
- The connection string lives in `DATABASE_URL` on the server, never in the repository or the client.
- The leaderboard API sends CORS headers only to the configured client origins.

## Reconnect tokens

Each seat has a random 144-bit token, sent only to its owner and stored in that tab's `sessionStorage`. It is never included in broadcast state, because it is the proof that lets a player reclaim their seat. Kicking a player deletes the seat, so the token stops working.

## Rendering safety

All user text (nicknames, chat, words) is inserted with `textContent`, never `innerHTML`, so text like `<img src=x onerror=…>` is shown as text and never runs (XSS).

## Known limitations

- There are no accounts, so a kicked player can rejoin under a new name with the room code.
- The leaderboard groups players by nickname without accounts, so anyone can play under someone else's name, and two friends in two tabs can play each other to collect points. Accounts would be needed to prevent this.
- Limits are per connection; someone opening many connections could still create load. A production deployment would add per-IP limits at a proxy (for example the hosting platform's).
