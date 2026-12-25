# API reference

dudl's real-time protocol runs over Socket.IO (WebSocket transport). Event names follow `<domain>:<action>`. The TypeScript source of truth is [`shared/src/events.ts`](../shared/src/events.ts): both the server and the client are compiled against it, so a wrong name or payload is a compile error.

The server validates every payload at runtime as well. Invalid messages are ignored; requests that take an acknowledgement (ack) get `{ ok: false, error }`. All events are rate-limited per connection (see [`security.md`](security.md)).

## Acknowledgements

Events marked **ack** take a callback as their last argument. The reply is:

```ts
{ ok: true, ...data } | { ok: false, error: string }   // error is shown to the user as-is
```

## Client → server

### Rooms

| Event | Payload | Ack | Who | Notes |
| --- | --- | --- | --- | --- |
| `room:create` | `{ nickname }` | `{ playerId, token, state }` | anyone | Creates a room; the creator is host |
| `room:join` | `{ nickname, code, spectate? }` | `{ playerId, token, state }` | anyone | `spectate: true` joins as a spectator (works when the room is full of players) |
| `room:rejoin` | `{ code, token }` | `{ playerId, token, state }` | seat owner | Reclaims a held seat after a refresh or dropped connection |
| `room:leave` | – | – | member | Gives the seat up immediately |
| `room:setRole` | `"player" \| "spectator"` | `{}` | member | Switch between playing and watching |
| `room:kick` | `playerId` | – | host | Removes a member |
| `room:transferHost` | `playerId` | – | host | Target must be connected |

`token` is a secret proving seat ownership. It is sent only to its owner and never appears in broadcast state.

### Drawing

Coordinates are in a fixed 800 × 600 logical space, so every screen size draws the same picture.

| Event | Payload | Who | Notes |
| --- | --- | --- | --- |
| `draw:start` | `{ id, tool, color, size, points }` | drawer | `tool`: `brush`, `eraser` or `fill` (a fill has exactly one point) |
| `draw:points` | `{ id, points }` | drawer | Flat `[x0, y0, x1, y1, …]`, at most 128 points, sent every 40 ms while drawing |
| `draw:undo` | – | drawer | Removes the drawer's last stroke |
| `draw:redo` | – | drawer | Restores the last undone stroke |
| `draw:clear` | – | drawer | Clears the canvas |

### Game

| Event | Payload | Ack | Who | Notes |
| --- | --- | --- | --- | --- |
| `game:start` | – | `{}` | host | Needs 2+ players |
| `game:chooseWord` | `index` | – | drawer | During the choosing phase |
| `game:updateSettings` | `Partial<{ rounds, drawTimeSec, hints, wordSource, difficulty, isPublic }>` | – | host | Lobby only; values must come from the option lists in `shared/src/game.ts` |
| `game:setCustomWords` | `text` (comma- or newline-separated) | `{ count, invalid }` | host | Lobby only; empty text clears the list |
| `game:returnToLobby` | – | – | host | After game over |
| `game:react` | `"like"`, `"dislike"` or `null` | – | anyone but the drawer | Rates the current drawing while it is drawn or on the reveal; `null` takes the rating back. One rating per person per turn |

### Chat

| Event | Payload | Notes |
| --- | --- | --- |
| `chat:send` | `text` (max 100 characters) | During drawing, a guesser's message is checked as a guess |

## Server → client

| Event | Payload | Sent to | When |
| --- | --- | --- | --- |
| `room:state` | `RoomState` | room | Any change to members, host, scores or game phase |
| `room:removed` | `"kicked" \| "replaced"` | one socket | Kicked, or the seat was reclaimed from another tab |
| `game:secret` | `{ turnId, kind: "choices", words }` or `{ turnId, kind: "word", word }` | one socket | Word choices to the drawer; the word to the drawer and to correct guessers |
| `draw:sync` | `Stroke[]` | one socket | Full canvas on join or rejoin |
| `draw:start`, `draw:points` | as sent | room except sender | Live drawing |
| `draw:remove` | `strokeId` | room | Undo |
| `draw:clear` | – | room | Clear, or a new turn |
| `chat:message` | `ChatMessage` | room, or a subset | See below |
| `rooms:public` | `PublicRoomSummary[]` | home screen | Public room list changed (batched every 0.5 s) |

### Chat message kinds

| `kind` | Meaning |
| --- | --- |
| `player` | A message. `scope: "guessed"` means only the drawer and correct guessers received it |
| `correct` | Someone guessed the word (the guess itself is never sent) |
| `close` | Private: your guess was one letter off |
| `system` | Announcements, with `tone`: `info`, `success` or `warning` |

### `RoomState`

```ts
{
  code: string;
  hostId: string;
  players: { id, nickname, score, isHost, role: "player" | "spectator", connected }[];
  game: {
    phase: "lobby" | "choosing" | "drawing" | "reveal" | "gameOver";
    round, totalRounds, turnId, drawerId;
    wordMask: string | null;        // "_ _ _" with spaces, hyphens and hint letters shown
    revealedWord: string | null;    // reveal phase only
    guessedIds: string[];
    reactions: { likes, dislikes } | null; // drawing and reveal only
    turnScores, standings;          // reveal / game over only
    settings, customWordCount;
    phaseEndsIn: number | null;     // ms left when sent (relative, so client clocks don't matter)
    phaseDuration: number | null;
  };
}
```

The secret word is never part of `RoomState`.

## HTTP

| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `{ ok, uptime, rooms, storage }` – used by the host's health check |
| `GET` | `/api/leaderboard?limit=1..50` | `{ entries: [{ rank, nickname, gamesPlayed, wins, totalScore, bestScore }] }` |

Both return JSON. CORS headers are sent only to origins listed in `CLIENT_ORIGIN`. Other methods get `405`, unknown paths `404`, and a database failure `503`.
