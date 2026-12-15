import {
  MIN_PLAYERS_TO_START,
  type GameSecret,
  type RoomState,
  type TurnEndReason,
  type TurnScore,
} from "@dudl/shared";
import { byId, createEl } from "../dom";
import { Countdown } from "./countdown";

export interface GameHandlers {
  onStart(): void;
  onChooseWord(index: number): void;
  onReturnToLobby(): void;
}

const roundLabel = byId<HTMLSpanElement>("round-label");
const wordDisplay = byId<HTMLDivElement>("word-display");
const overlay = byId<HTMLDivElement>("board-overlay");
const overlayContent = byId<HTMLDivElement>("overlay-content");
const toolbar = byId<HTMLDivElement>("toolbar");
const countdown = new Countdown(byId("timer"), byId("timer-label"), byId("timer-bar"));

let handlers: GameHandlers | null = null;
let errorMessage: string | null = null;
let lastPhaseKey = "";

export function bindGame(gameHandlers: GameHandlers): void {
  handlers = gameHandlers;
}

/** Shows an error in the overlay until the phase changes (e.g. a failed start). */
export function setGameError(message: string | null): void {
  errorMessage = message;
}

export function resetGameView(): void {
  countdown.stop();
  errorMessage = null;
  lastPhaseKey = "";
}

const END_REASONS: Record<TurnEndReason, (drawer: string) => string> = {
  timeUp: () => "Time's up!",
  drawerLeft: (drawer) => `${drawer} left the game.`,
  allGuessed: () => "Everyone guessed it!",
};

/** Renders the game bar, board overlay and tool visibility for the current state. */
export function renderGame(state: RoomState, selfId: string, secret: GameSecret | null): void {
  const game = state.game;
  const isHost = state.hostId === selfId;
  const isDrawer = game.drawerId === selfId;
  const drawerName = state.players.find((p) => p.id === game.drawerId)?.nickname ?? "The drawer";
  const hostName = state.players.find((p) => p.id === state.hostId)?.nickname ?? "the host";
  const mySecret = secret && secret.turnId === game.turnId ? secret : null;

  const phaseKey = `${game.phase}:${game.turnId}`;
  if (phaseKey !== lastPhaseKey) {
    errorMessage = null;
    lastPhaseKey = phaseKey;
  }

  // Round
  roundLabel.textContent =
    game.phase === "lobby" ? "Lobby" : game.phase === "gameOver" ? "Game over" : `Round ${game.round} of ${game.totalRounds}`;

  // Timer
  if (game.phaseEndsIn !== null && game.phaseDuration !== null) countdown.start(game.phaseEndsIn, game.phaseDuration);
  else countdown.stop();

  // Word
  wordDisplay.replaceChildren(...renderWord(state, isDrawer, drawerName, mySecret));

  // Tools are visible only to the drawer while drawing.
  toolbar.dataset.hidden = String(!(isDrawer && game.phase === "drawing"));

  // Overlay
  const content = renderOverlay();
  overlay.hidden = content.length === 0;
  overlayContent.replaceChildren(...content);

  function renderOverlay(): HTMLElement[] {
    switch (game.phase) {
      case "lobby": {
        const enough = state.players.length >= MIN_PLAYERS_TO_START;
        const items: HTMLElement[] = [createEl("h2", { text: "Ready to play?" })];
        if (isHost) {
          items.push(
            createEl("p", {
              text: enough
                ? `${state.players.length} players are here. Start when everyone has joined.`
                : `Waiting for at least ${MIN_PLAYERS_TO_START} players. Share the invite link.`,
            }),
          );
          const start = button("Start game", "button primary", () => handlers?.onStart());
          start.disabled = !enough;
          items.push(start);
        } else {
          items.push(createEl("p", { text: `Waiting for ${hostName} to start the game.` }));
        }
        return withError(items);
      }

      case "choosing": {
        if (isDrawer && mySecret?.kind === "choices") {
          const choices = createEl("div", { className: "word-choices" });
          mySecret.words.forEach((word, index) => {
            choices.append(button(word, "button word-choice", () => handlers?.onChooseWord(index)));
          });
          return [createEl("h2", { text: "Choose a word to draw" }), choices];
        }
        return [createEl("h2", { text: `${drawerName} is choosing a word…` })];
      }

      case "reveal": {
        const reason = game.turnEndReason ? END_REASONS[game.turnEndReason](drawerName) : "";
        const items: HTMLElement[] = [createEl("p", { className: "overlay-eyebrow", text: reason })];
        if (game.revealedWord) {
          items.push(createEl("p", { text: "The word was" }));
          items.push(createEl("h2", { className: "revealed-word", text: game.revealedWord }));
        }
        if (game.turnScores?.length) items.push(renderTurnScores(game.turnScores, game.drawerId));
        return items;
      }

      case "gameOver": {
        const items: HTMLElement[] = [createEl("h2", { text: "Game over" })];
        if (isHost) items.push(button("Back to lobby", "button primary", () => handlers?.onReturnToLobby()));
        else items.push(createEl("p", { text: `Waiting for ${hostName} to continue.` }));
        return items;
      }

      case "drawing":
        return [];
    }
  }
}

function renderWord(
  state: RoomState,
  isDrawer: boolean,
  drawerName: string,
  secret: GameSecret | null,
): HTMLElement[] {
  const game = state.game;
  switch (game.phase) {
    case "lobby":
      return [createEl("span", { className: "word-hint", text: "Waiting to start" })];
    case "choosing":
      return [
        createEl("span", {
          className: "word-hint",
          text: isDrawer ? "Choose a word" : `${drawerName} is choosing…`,
        }),
      ];
    case "drawing":
      if (isDrawer && secret?.kind === "word") {
        return [
          createEl("span", { className: "word-hint", text: "Draw" }),
          createEl("span", { className: "word-secret", text: secret.word }),
        ];
      }
      return game.wordMask ? renderMask(game.wordMask) : [];
    case "reveal":
      return game.revealedWord
        ? [createEl("span", { className: "word-secret", text: game.revealedWord })]
        : [createEl("span", { className: "word-hint", text: "Turn skipped" })];
    case "gameOver":
      return [createEl("span", { className: "word-hint", text: "Thanks for playing" })];
  }
}

/** Renders "___ _____" as letter slots plus the word lengths, e.g. "3 5". */
function renderMask(mask: string): HTMLElement[] {
  const slots = createEl("span", { className: "word-mask" });
  slots.setAttribute("aria-label", `Hidden word, ${mask.replace(/[\s-]/g, "").length} letters`);
  for (const char of mask) {
    slots.append(
      createEl("span", {
        className: char === "_" ? "slot" : char === " " ? "gap" : "slot revealed",
        text: char === "_" || char === " " ? "" : char,
      }),
    );
  }
  const lengths = mask
    .split(/[\s-]+/)
    .map((part) => part.length)
    .join(" ");
  return [slots, createEl("span", { className: "word-length", text: lengths })];
}

function renderTurnScores(scores: TurnScore[], drawerId: string | null): HTMLElement {
  const list = createEl("ol", { className: "turn-scores" });
  for (const score of scores) {
    const li = createEl("li", { className: score.points > 0 ? "scored" : "" });
    li.append(
      createEl("span", { text: score.playerId === drawerId ? `${score.nickname} (drawer)` : score.nickname }),
      createEl("span", { className: "turn-points", text: `+${score.points}` }),
    );
    list.append(li);
  }
  return list;
}

function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const el = createEl("button", { className, text });
  el.type = "button";
  el.addEventListener("click", onClick);
  return el;
}

function withError(items: HTMLElement[]): HTMLElement[] {
  if (errorMessage) items.push(createEl("p", { className: "error", text: errorMessage }));
  return items;
}
