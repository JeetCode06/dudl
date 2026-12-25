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

- Windows and Linux disagree on line endings; `.gitattributes` keeps them consistent so diffs only show real changes.

---

## Step 2: Rooms and players (2026-12-14)

**What:** create a room or join with a 6-character code or invite link, unique nicknames per room, and a live player list.

**Decisions**

- **`RoomManager` owns membership.** Handlers never edit room data directly, so rules such as "the host passes to the longest-standing player" live in one place and are unit-tested.
- **Room codes skip look-alike characters** (0/O, 1/I/L): 31⁶ ≈ 887 million codes, easy to read aloud.
- **Acknowledgements for create/join**, so the client gets a clear success or error message instead of guessing from later events.

**Notes / problems**

- Joining a second room has to leave the first one cleanly, or the socket ends up receiving events from both.

---

## Step 3: Drawing canvas (2026-12-14)

**What:** canvas with colour palette, brush sizes, eraser and clear, working with mouse, pen and touch.

**Decisions**

- **A fixed 800 × 600 logical canvas.** Points are stored in this space and scaled to the screen, so a stroke drawn on a phone lands in the same place on a laptop.
- **Strokes are data** (`{ id, tool, colour, size, points }`), not pixels. They are tiny to send and can be redrawn at any size, which later made undo and PNG export straightforward.
- **Pointer Events** cover mouse, pen and touch with one code path; `touch-action: none` stops the page scrolling while drawing.

---

## Step 4: Real-time drawing sync (2026-12-14)

**What:** strokes appear live for everyone; late joiners receive the drawing so far.

**Decisions**

- **Points are batched every 40 ms** (at most 25 messages a second) instead of one message per mouse move, which can be hundreds a second.
- **The server keeps a copy of the canvas** (`CanvasState`) with per-stroke ownership and size limits, and sends it as `draw:sync` to anyone who joins.
- **Every point is validated**: finite numbers inside the canvas, at most 128 per message, only for strokes the sender owns.

---

## Step 5: Game engine (2026-12-14)

**What:** turns, word choice, server timer and phases: lobby → choosing → drawing → reveal → game over.

**Decisions**

- **The server is the source of truth.** It holds the word, timer, scores and turn order; clients only display snapshots. The word goes only to the drawer (`io.to(socketId)`); everyone else gets a mask.
- **Relative time.** The server sends "ms left" instead of a deadline timestamp, so a wrong clock on a player's device does not matter.
- **The `Game` class reaches the network only through hooks**, so it can be unit-tested with fake timers and no sockets.

**Notes / problems**

- Node's mock timers do not fire a timer created during the same `tick()`, so tests advance each phase separately.

---

## Step 6: Chat, guessing and scoring (2026-12-15)

**What:** guesses in chat, near-miss hints, points for speed, and private chat between players who already know the word.

**Decisions**

- **Guesses are normalised** (case, accents, punctuation, spaces), so "Ice-Cream!" matches "ice cream". One typo away counts as "close" for words of 4+ letters.
- **Correct guesses are never echoed**; a message that contains the answer is shown only to its sender. See `docs/scoring.md` for the formula.
- **Text is inserted with `textContent`**, never `innerHTML`, so chat cannot inject HTML or scripts.

**Notes / problems**

- "The word was …" appeared before "X guessed the word!" when the last guess ended the turn. The game now announces the correct guess itself, before ending the turn.

---

## Step 7: Settings, final results, play again (2026-12-15)

**What:** host chooses rounds and draw time; podium and standings at the end; play again.

**Decisions**

- **Settings are whitelisted**: only known keys with values from fixed option lists, host only, never mid-game.
- **Competition ranking** (1, 1, 3) so tied players share a place.

**Notes / problems**

- A player joining re-rendered the host's settings and closed an open dropdown. The overlay is now rebuilt only when what it shows actually changes.

---

## Bonus 1: Hints, custom words, public rooms (2026-12-15)

- Hint letters are revealed by the server at evenly spaced times, never more than half the word.
- Custom word lists are validated and filtered; only their count is broadcast, never the words.
- Public rooms are pushed to the home screen through a "lobby" channel, batched to one update per 0.5 s.

## Bonus 2: Reconnection and host controls (2026-12-15)

- Each seat has a random secret token stored in that tab's `sessionStorage`. A dropped player keeps their seat and score for 30 s and reclaims it with the token.
- A drawer who drops ends the turn; the host role passes on immediately so the room is never stuck.
- Host can kick (two-step confirm) and transfer host.
- **Problem:** a guesser who refreshed after guessing saw only blanks. Correct guessers are now sent the word privately, and again after rejoining.

## Bonus 3: Fill, undo/redo, save drawing (2026-12-23)

- Fill is a scanline flood fill with a one-pixel overlap so no white halo is left along anti-aliased edges. It is sent as a one-point stroke, so it syncs and undoes like any other.
- Undo/redo are decided by the server (`draw:remove`, redo arrives as `draw:start`), so every screen stays identical.
- "Save drawing" redraws the strokes onto a 1600 × 1200 canvas for a sharp PNG.
- **Problem:** a variable named `history` hid the browser's `window.history`; renamed.

## Bonus 4: Rate limiting and profanity filter (2026-12-23)

- Token buckets per connection and per kind of action (burst plus sustained rate). Connections that keep flooding are disconnected.
- The profanity filter matches whole words (avoiding the "Scunthorpe problem"), handles look-alike characters and spaced-out letters, and treats stretched letters only at 3+ repeats so "shiitake" is not flagged.
- **Problem:** older tests deliberately send bursts and started failing. Rather than loosen real limits, `RATE_LIMIT_SCALE` (default 1) lets functional tests run faster while a dedicated test checks the real limits.

## Bonus 5: Spectators, leaderboard, sound (2026-12-23)

- Spectators share the players map with a `role` field; the game only ever uses `participants()`. Spectators never receive the word, otherwise a second tab could be used to cheat.
- Finished games are stored in PostgreSQL (production) or SQLite (local) behind one `GameStore` interface; the same tests run against all backends. Queries are parameterised (SQL injection is tested).
- Sounds are synthesised with the Web Audio API, so there are no audio files. Animations respect `prefers-reduced-motion`.
- **Problems:** the drawer's share counted a guesser who had left; the toolbar fell below the screen at 1280 × 720; the production bundle rewrote `node:sqlite` to `sqlite`. All fixed, each with a test or a check of the built server.

---

## Step 9: Deployment (2026-12-23)

**What:** server on Render (Singapore), database on Neon, client on Cloudflare (Workers static assets).

**Decisions**

- **A long-running server is required.** Rooms live in memory and every player holds a WebSocket open, so serverless function hosts would need a rewrite. Render runs a normal Node process.
- **Postgres outside the server.** Render's free disk is wiped on every restart, so the leaderboard lives in Neon.
- **Client on a CDN, separate from the server.** The page loads instantly even while the free server is waking up, and shows a notice explaining the wait.
- **Configuration as code:** `render.yaml` describes the server and `wrangler.jsonc` the client; secrets (`DATABASE_URL`) are entered in the dashboard, never committed. The public server URL is set in the build command in `wrangler.jsonc`, since it ends up in the browser bundle anyway.

**Notes / problems**

- The first client deploy showed "There is nothing here yet": the project had been created as a Cloudflare Worker, which needs a `wrangler.jsonc` saying which files to serve.
- The server's `CLIENT_ORIGIN` was still the local address after the first deploy, so the live site could not connect until it was set to the deployed client URL.

---

## Visual refresh (2026-12-23)

**What:** a playful game look: violet background with a hand-drawn doodle pattern, a colourful outlined logo, white panels with thick outlines and hard shadows, buttons that sink when pressed, and a cartoon face per player.

**Decisions**

- **Avatars are generated, not uploaded.** A hash of the nickname picks a colour, eyes, mouth and cheeks, so the same name always gets the same face (also after reconnecting) and nothing needs storing or moderating. They are built with DOM APIs, never `innerHTML`.
- **Bright buttons use dark text.** White text on light green would fail contrast checks.
- **Fonts are bundled** (Fredoka and Nunito via Fontsource, OFL licence) instead of loaded from Google, so there are no third-party requests and the look does not depend on another service.

**Notes / problems**

- Thicker outlines and shadows added height, so at 1280 × 720 the page scrolled. Shrinking the board made the toolbar wrap to three rows, which was worse; trimming spacing around the board fixed it.
- A browser test searched the whole page source for the secret word and failed because the stylesheet contains words like "star". It now checks only what the guest can see.

---

## Custom domain and final cleanup (2026-12-23)

- **Domain:** `playdudl.me`, free for a year through the GitHub Student Pack (Namecheap). Its nameservers point to Cloudflare, where the domain and `www` are attached to the Worker; the server's `CLIENT_ORIGIN` lists both. Nameserver changes took about 40 minutes to spread.
- **Cleanup:** turned on TypeScript's `noUnusedLocals` and `noUnusedParameters` so unused code is a compile error, made values that were only used inside their own file private, removed a dead CSS rule and merged duplicates, fixed comments that no longer matched the code, and added a favicon and link-preview text.

---

## Phone layout (2026-12-24)

- **Problem:** on a phone the room was one long column (board, then chat, then players), so you had to scroll to see the word, the drawing, the scores and the chat together, and the keyboard covered half of it.
- **Fix:** the room now fills exactly one screen with no page scrolling. The board sits on top at the largest 4:3 size that fits; players and chat sit side by side underneath and scroll on their own. `viewport.ts` reads the visual viewport (the part of the screen the keyboard leaves visible) into a `--app-h` CSS variable, so the layout shrinks to fit when the keyboard opens, and the room bar and top bar hide while typing.
- Player rows show the name with points underneath; host actions appear when a row is tapped (marked with "⋯"). The drawing tools fit in two rows down to a 360 px wide phone. In the lobby and on the podium the board grows taller, since nobody is drawing.
- Desktop layout is unchanged.

---

## Word difficulty (2026-12-24)

- **What:** the host picks a starting difficulty in the lobby: Easy → Hard (the default), Medium → Hard, or Hard. Built-in words start at that level and get harder as the rounds go on, so the last round is hard. In a 3-round game starting easy, the rounds go easy, medium, hard; 5 rounds go easy, easy, medium, medium, hard. The current level shows next to the round number ("Round 2 of 3 · Medium").
- **How:** `levelForRound()` in `shared/src/game.ts` works out the level from the starting level, the round and the number of rounds. The server uses it to pick words and the client uses the same function for the label, so the two can never disagree.
- **Words:** the built-in list is now split into three lists: 152 easy (single objects anyone can draw), 188 medium (less obvious things, places and actions) and 130 new hard words (ideas, events and sayings such as "black hole", "brain freeze", "all-nighter" and "spill the beans").
- Difficulty applies to built-in words only. In a custom-only game the setting is hidden; in a mixed game the custom words are added to the built-in words of the round's level.
- Scoring is unchanged.

---

## Keep-awake ping and drawing ratings (2026-12-25)

- **Keep-awake:** Render's free server sleeps after 15 idle minutes, and the next visitor waited about a minute. The Cloudflare Worker that serves the site now also has a small script (`worker/index.ts`) with a cron trigger that requests `/health` every 10 minutes from 06:30 to 01:30 India time. That keeps the server awake for about 19 hours a day, using roughly 590 of Render's 750 free hours a month; overnight it sleeps and the existing "waking up" notice covers the first visit. No extra account or service is needed. Tested locally with `wrangler dev --test-scheduled`.
- **Ratings:** while a drawing is being drawn and on the reveal, everyone except the drawer can give it a 👍 or 👎 (one rating each, which they can change or take back). The counts sit in the corner of the board for everyone and stay visible above the reveal screen. The drawer's buttons are read-only and play a soft chime for each new like. The server keeps the ratings per turn (`game:react`, validated, rate-limited with the other game events) and clears them when the next turn starts; someone who leaves takes their rating with them. Ratings don't affect scores.
