import {
  DRAW_TIME_OPTIONS,
  MIN_PLAYERS_TO_START,
  ROUND_OPTIONS,
  type EditableSettings,
  type GameSecret,
  type RoomState,
  type Standing,
  type TurnEndReason,
  type TurnScore,
} from "@dudl/shared";
import { byId, createEl } from "../dom";
import { Countdown } from "./countdown";

export interface GameHandlers {
  onStart(): void;
  onChooseWord(index: number): void;
  onReturnToLobby(): void;
  onUpdateSettings(changes: Partial<EditableSettings>): void;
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
let lastOverlayKey = "";
/** Lobby elements updated in place when only the player count changes. */
let lobbyStatus: { text: HTMLElement; start: HTMLButtonElement } | null = null;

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
  lastOverlayKey = "";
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

  // Overlay: rebuilt only when what it shows has changed, so open dropdowns and
  // focused buttons are not replaced by unrelated updates (e.g. a score change).
  const overlayKey = JSON.stringify({
    phase: game.phase,
    turnId: game.turnId,
    isHost,
    isDrawer,
    hostName,
    drawerName,
    choices: mySecret?.kind === "choices" ? mySecret.words : null,
    revealed: game.revealedWord,
    reason: game.turnEndReason,
    turnScores: game.turnScores,
    standings: game.standings,
    gameOverReason: game.gameOverReason,
    settings: game.settings,
    errorMessage,
    selfId,
  });
  if (overlayKey !== lastOverlayKey) {
    lastOverlayKey = overlayKey;
    lobbyStatus = null;
    const content = renderOverlay();
    overlay.hidden = content.length === 0;
    overlay.dataset.phase = game.phase;
    overlayContent.replaceChildren(...content);
  }
  if (lobbyStatus) updateLobbyStatus(lobbyStatus, state.players.length);

  function renderOverlay(): HTMLElement[] {
    switch (game.phase) {
      case "lobby": {
        const items: HTMLElement[] = [createEl("h2", { text: "Ready to play?" })];
        if (isHost) {
          const text = createEl("p");
          const start = button("Start game", "button primary", () => handlers?.onStart());
          lobbyStatus = { text, start };
          items.push(renderSettingsForm(state), text, start);
        } else {
          items.push(createEl("p", { className: "settings-summary", text: settingsSummary(state) }));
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

      case "gameOver":
        return withError(renderGameOver(game.standings ?? [], game.gameOverReason, selfId, isHost, hostName));

      case "drawing":
        return [];
    }
  }
}

// Lobby

function updateLobbyStatus(status: { text: HTMLElement; start: HTMLButtonElement }, playerCount: number): void {
  const enough = playerCount >= MIN_PLAYERS_TO_START;
  status.text.textContent = enough
    ? `${playerCount} players are here. Start when everyone has joined.`
    : `Waiting for at least ${MIN_PLAYERS_TO_START} players. Share the invite link.`;
  status.start.disabled = !enough;
}

function settingsSummary(state: RoomState): string {
  const { rounds, drawTimeSec } = state.game.settings;
  return `${rounds} ${rounds === 1 ? "round" : "rounds"} · ${drawTimeSec} seconds to draw`;
}

function renderSettingsForm(state: RoomState): HTMLElement {
  const { rounds, drawTimeSec } = state.game.settings;
  const form = createEl("div", { className: "settings" });
  form.append(
    selectField("Rounds", ROUND_OPTIONS, rounds, String, (value) => handlers?.onUpdateSettings({ rounds: value })),
    selectField("Draw time", DRAW_TIME_OPTIONS, drawTimeSec, (v) => `${v} s`, (value) =>
      handlers?.onUpdateSettings({ drawTimeSec: value }),
    ),
  );
  return form;
}

function selectField<T extends number>(
  label: string,
  options: readonly T[],
  current: number,
  format: (value: T) => string,
  onChange: (value: T) => void,
): HTMLElement {
  const wrapper = createEl("label", { className: "settings-field" });
  const select = createEl("select");
  for (const value of options) {
    const option = createEl("option", { text: format(value) });
    option.value = String(value);
    option.selected = value === current;
    select.append(option);
  }
  select.addEventListener("change", () => onChange(Number(select.value) as T));
  wrapper.append(createEl("span", { text: label }), select);
  return wrapper;
}

// Game over

function renderGameOver(
  standings: Standing[],
  reason: string | null,
  selfId: string,
  isHost: boolean,
  hostName: string,
): HTMLElement[] {
  const winners = standings.filter((s) => s.rank === 1);
  const title =
    reason === "notEnoughPlayers"
      ? "Not enough players"
      : winners.length === 1
        ? `${winners[0]!.nickname} wins!`
        : winners.length > 1
          ? "It's a tie!"
          : "Game over";

  const items: HTMLElement[] = [
    createEl("p", { className: "overlay-eyebrow", text: "Game over" }),
    createEl("h2", { className: "winner-title", text: title }),
  ];

  if (standings.length > 0) items.push(renderPodium(standings.slice(0, 3), selfId));
  if (standings.length > 3) items.push(renderStandingsList(standings.slice(3), selfId));

  if (isHost) {
    const actions = createEl("div", { className: "row overlay-actions" });
    actions.append(
      button("Play again", "button primary", () => handlers?.onStart()),
      button("Change settings", "button", () => handlers?.onReturnToLobby()),
    );
    items.push(actions);
  } else {
    items.push(createEl("p", { text: `Waiting for ${hostName} to start a new game.` }));
  }
  return items;
}

/** Top three, displayed in podium order: 2nd, 1st, 3rd. */
function renderPodium(top: Standing[], selfId: string): HTMLElement {
  const podium = createEl("ol", { className: "podium" });
  const order = [1, 0, 2];
  for (const index of order) {
    const standing = top[index];
    if (!standing) continue;
    const place = createEl("li", { className: `podium-place place-${index + 1}` });
    if (standing.playerId === selfId) place.classList.add("is-self");
    place.append(
      createEl("span", { className: "podium-name", text: standing.nickname }),
      createEl("span", { className: "podium-score", text: `${standing.score} pts` }),
      createEl("span", { className: "podium-block", text: `#${standing.rank}` }),
    );
    podium.append(place);
  }
  return podium;
}

function renderStandingsList(rest: Standing[], selfId: string): HTMLElement {
  const list = createEl("ol", { className: "standings" });
  for (const standing of rest) {
    const li = createEl("li", { className: standing.playerId === selfId ? "is-self" : "" });
    li.append(
      createEl("span", { className: "standing-rank", text: `#${standing.rank}` }),
      createEl("span", { className: "standing-name", text: standing.nickname }),
      createEl("span", { className: "standing-score", text: `${standing.score} pts` }),
    );
    list.append(li);
  }
  return list;
}

// Game bar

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

// Helpers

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
