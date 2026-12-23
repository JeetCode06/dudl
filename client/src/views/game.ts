import {
  DRAW_TIME_OPTIONS,
  HINT_OPTIONS,
  MIN_PLAYERS_TO_START,
  ROUND_OPTIONS,
  WORD_DIFFICULTIES,
  parseWordList,
  type AckResult,
  type EditableSettings,
  type GameSecret,
  type RoomState,
  type Standing,
  type TurnEndReason,
  type TurnScore,
  type WordDifficulty,
  type WordLevel,
  type WordSource,
} from "@dudl/shared";
import { byId, createEl } from "../dom";
import { createAvatar } from "./avatar";
import { Countdown } from "./countdown";

export interface GameHandlers {
  onStart(): void;
  onChooseWord(index: number): void;
  onReturnToLobby(): void;
  onUpdateSettings(changes: Partial<EditableSettings>): void;
  onSaveCustomWords(text: string): Promise<AckResult<{ count: number; invalid: string[] }>>;
}

const roundLabel = byId<HTMLSpanElement>("round-label");
const wordDisplay = byId<HTMLDivElement>("word-display");
const overlay = byId<HTMLDivElement>("board-overlay");
const overlayContent = byId<HTMLDivElement>("overlay-content");
const toolbar = byId<HTMLDivElement>("toolbar");
const countdown = new Countdown(byId("timer"), byId("timer-label"), byId("timer-bar"));

let handlers: GameHandlers | null = null;

/** Registers a callback for each second of the phase countdown. */
export function onCountdownSecond(callback: (secondsLeft: number) => void): void {
  countdown.onSecond = callback;
}
let errorMessage: string | null = null;
let lastPhaseKey = "";
let lastOverlayKey = "";
/** Host's custom word editor state, kept across re-renders. */
let customDraft = "";
let customOpen = false;
let customStatus: { text: string; tone: "ok" | "error" } | null = null;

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
  const isSpectator = state.players.find((p) => p.id === selfId)?.role === "spectator";
  const playerCount = state.players.filter((p) => p.role === "player").length;
  const drawerName = state.players.find((p) => p.id === game.drawerId)?.nickname ?? "The drawer";
  const hostName = state.players.find((p) => p.id === state.hostId)?.nickname ?? "the host";
  const mySecret = secret && secret.turnId === game.turnId ? secret : null;

  const phaseKey = `${game.phase}:${game.turnId}`;
  if (phaseKey !== lastPhaseKey) {
    errorMessage = null;
    lastPhaseKey = phaseKey;
  }

  roundLabel.textContent =
    game.phase === "lobby" ? "Lobby" : game.phase === "gameOver" ? "Game over" : `Round ${game.round} of ${game.totalRounds}`;

  if (game.phaseEndsIn !== null && game.phaseDuration !== null) countdown.start(game.phaseEndsIn, game.phaseDuration);
  else countdown.stop();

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
    isSpectator,
    hostName,
    drawerName,
    choices: mySecret?.kind === "choices" ? mySecret.words : null,
    revealed: game.revealedWord,
    reason: game.turnEndReason,
    turnScores: game.turnScores,
    standings: game.standings,
    gameOverReason: game.gameOverReason,
    settings: game.settings,
    customWordCount: game.customWordCount,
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
  if (lobbyStatus) updateLobbyStatus(lobbyStatus, playerCount);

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
        if (isSpectator) {
          items.push(createEl("p", { className: "muted", text: "You're watching. Choose Play at the top to join in." }));
        }
        return withError(items);
      }

      case "choosing": {
        if (isDrawer && mySecret?.kind === "choices") {
          const choices = createEl("div", { className: "word-choices" });
          const showLevels = game.settings.difficulty === "any" && game.settings.wordSource !== "custom";
          mySecret.words.forEach((word, index) => {
            const choice = button(word, "button word-choice", () => handlers?.onChooseWord(index));
            // Optional chaining covers an older server during a deploy.
            const level = mySecret.levels?.[index];
            if (showLevels && level) {
              choice.dataset.level = level;
              choice.append(createEl("span", { className: "word-level", text: LEVEL_LABELS[level] }));
            }
            choices.append(choice);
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

const WORD_SOURCE_LABELS: Record<WordSource, string> = {
  default: "Built-in words",
  mixed: "Built-in + custom",
  custom: "Custom only",
};

const DIFFICULTY_LABELS: Record<WordDifficulty, string> = {
  any: "One of each",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

const LEVEL_LABELS: Record<WordLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

function settingsSummary(state: RoomState): string {
  const { rounds, drawTimeSec, hints, wordSource, difficulty, isPublic } = state.game.settings;
  return [
    `${rounds} ${rounds === 1 ? "round" : "rounds"}`,
    `${drawTimeSec} s to draw`,
    hints === 0 ? "no hints" : `${hints} ${hints === 1 ? "hint" : "hints"}`,
    WORD_SOURCE_LABELS[wordSource].toLowerCase(),
    ...(wordSource === "custom" ? [] : [difficulty === "any" ? "mixed difficulty" : `${difficulty} words`]),
    isPublic ? "public room" : "private room",
  ].join(" · ");
}

function renderSettingsForm(state: RoomState): HTMLElement {
  const { rounds, drawTimeSec, hints, wordSource, difficulty, isPublic } = state.game.settings;
  const update = (changes: Partial<EditableSettings>) => handlers?.onUpdateSettings(changes);

  const fields = createEl("div", { className: "settings" });
  fields.append(
    selectField("Rounds", ROUND_OPTIONS.map((v) => ({ value: v, label: String(v) })), rounds, (v) => update({ rounds: v })),
    selectField("Draw time", DRAW_TIME_OPTIONS.map((v) => ({ value: v, label: `${v} s` })), drawTimeSec, (v) =>
      update({ drawTimeSec: v }),
    ),
    selectField("Hints", HINT_OPTIONS.map((v) => ({ value: v, label: v === 0 ? "Off" : `${v} letters` })), hints, (v) =>
      update({ hints: v }),
    ),
  );
  // Difficulty only applies to built-in words.
  if (wordSource !== "custom") {
    fields.append(
      selectField(
        "Difficulty",
        WORD_DIFFICULTIES.map((v) => ({ value: v, label: DIFFICULTY_LABELS[v] })),
        difficulty,
        (v) => update({ difficulty: v }),
      ),
    );
  }
  fields.append(
    selectField(
      "Words",
      (Object.keys(WORD_SOURCE_LABELS) as WordSource[]).map((v) => ({ value: v, label: WORD_SOURCE_LABELS[v] })),
      wordSource,
      (v) => update({ wordSource: v }),
    ),
    selectField(
      "Room",
      [
        { value: false, label: "Private (invite only)" },
        { value: true, label: "Public (listed)" },
      ],
      isPublic,
      (v) => update({ isPublic: v }),
    ),
  );

  const wrapper = createEl("div", { className: "settings-wrapper" });
  wrapper.append(fields);
  if (wordSource !== "default") wrapper.append(renderCustomWords(state.game.customWordCount));
  return wrapper;
}

function selectField<T extends string | number | boolean>(
  label: string,
  options: { value: T; label: string }[],
  current: T,
  onChange: (value: T) => void,
): HTMLElement {
  const wrapper = createEl("label", { className: "settings-field" });
  const select = createEl("select");
  options.forEach((option, index) => {
    const el = createEl("option", { text: option.label });
    el.value = String(index);
    el.selected = option.value === current;
    select.append(el);
  });
  select.addEventListener("change", () => {
    const option = options[Number(select.value)];
    if (option) onChange(option.value);
  });
  wrapper.append(createEl("span", { text: label }), select);
  return wrapper;
}

/** Collapsible editor for the host's custom word list. */
function renderCustomWords(savedCount: number): HTMLElement {
  const details = createEl("details", { className: "custom-words" });
  details.open = customOpen;
  details.addEventListener("toggle", () => (customOpen = details.open));
  details.append(createEl("summary", { text: `Custom words (${savedCount} saved)` }));

  const textarea = createEl("textarea");
  textarea.rows = 4;
  textarea.value = customDraft;
  textarea.placeholder = "Separate words with commas or new lines, e.g. teapot, ice cream, auto rickshaw";
  textarea.setAttribute("aria-label", "Custom words");

  const preview = createEl("p", { className: "custom-preview" });
  const status = createEl("p", { className: "custom-status" });
  const save = createEl("button", { className: "button", text: "Save words" });
  save.type = "button";

  const updatePreview = () => {
    const { words, invalid } = parseWordList(textarea.value);
    preview.textContent =
      `${words.length} ${words.length === 1 ? "word" : "words"}` + (invalid.length ? `, ${invalid.length} skipped` : "");
  };
  const showStatus = () => {
    status.hidden = !customStatus;
    status.textContent = customStatus?.text ?? "";
    status.dataset.tone = customStatus?.tone ?? "";
  };

  textarea.addEventListener("input", () => {
    customDraft = textarea.value;
    updatePreview();
  });
  save.addEventListener("click", async () => {
    if (!handlers) return;
    save.disabled = true;
    const result = await handlers.onSaveCustomWords(textarea.value);
    save.disabled = false;
    customStatus = result.ok
      ? {
          tone: "ok",
          text:
            `Saved ${result.count} ${result.count === 1 ? "word" : "words"}.` +
            (result.invalid.length ? ` Skipped: ${result.invalid.join(", ")}` : ""),
        }
      : { tone: "error", text: result.error };
    showStatus();
  });

  updatePreview();
  showStatus();

  const row = createEl("div", { className: "custom-actions" });
  row.append(preview, save);
  details.append(textarea, row, status);
  return details;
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
      createAvatar(standing.nickname, "avatar podium-avatar"),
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
      if (secret?.kind === "word") {
        return [
          createEl("span", { className: "word-hint", text: isDrawer ? "Draw" : "You got it" }),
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

/**
 * Renders "___ _____" as letter slots plus the word lengths, e.g. "3 5".
 * Each word's slots are grouped so a line can only wrap between words.
 */
function renderMask(mask: string): HTMLElement[] {
  const slots = createEl("span", { className: "word-mask" });
  slots.setAttribute("aria-label", `Hidden word, ${mask.replace(/[\s-]/g, "").length} letters`);
  for (const part of mask.split(" ")) {
    const group = createEl("span", { className: "word-group" });
    for (const char of part) {
      group.append(
        createEl("span", {
          className: char === "_" ? "slot" : char === "-" ? "dash" : "slot revealed",
          text: char === "_" ? "" : char,
        }),
      );
    }
    slots.append(group);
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
