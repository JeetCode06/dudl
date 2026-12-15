# Scoring

All scoring happens on the server (`server/src/game/scoring.ts`), at the moment a guess is checked. Clients only display the results.

## Guessers

A correct guess earns between **100 and 500 points**, depending on how much drawing time was left when the guess arrived:

```
points = round5( 100 + 400 × timeLeft / drawTime )
```

| Time left (of 80 s) | Points |
| --- | --- |
| 80 s (instant) | 500 |
| 60 s | 400 |
| 40 s | 300 |
| 20 s | 200 |
| 0 s | 100 |

- Earlier guesses always earn at least as much as later ones.
- Every correct guess earns at least 100, so a late guess is still worth making.
- `timeLeft` is measured on the server, so a slow connection or a modified client cannot change it.

## Drawer

The drawer earns up to **300 points**, in proportion to the share of guessers who got the word:

```
points = round5( 300 × correctGuessers / totalGuessers )
```

| Players guessing | Got it | Drawer points |
| --- | --- | --- |
| 3 | 3 | 300 |
| 3 | 2 | 200 |
| 3 | 1 | 100 |
| 4 | 1 | 75 |
| any | 0 | 0 |

- Using a proportion instead of a fixed amount per guesser keeps scores comparable between small and large rooms.
- The drawer is scored when the turn ends, because the final count is only known then.
- `totalGuessers` is the number of non-drawing players in the room when the turn ends.

`round5` rounds to the nearest multiple of 5 so scores stay readable.

## When a turn ends

- **Everyone guessed:** the turn ends immediately and moves to the reveal.
- **Time ran out:** guessers who did not get it earn 0.
- **The drawer left:** guessers keep the points they already earned; the drawer earns nothing.

## What counts as a correct guess

Guesses are compared after normalising both the guess and the word: case, accents, punctuation and spaces are ignored (`"Ice-Cream!"` matches `"ice cream"`). See `server/src/game/guess.ts`.

- **Close guesses** (one typo away from a word of 4 or more letters) are shown to everyone as a normal wrong guess, and the guesser privately sees "… is close!".
- **Messages containing the word** (for example "is it a cat?") are shown only to the sender, so they cannot leak the answer.
- **The drawer and players who already guessed** can still chat, but only with each other until the turn ends.
