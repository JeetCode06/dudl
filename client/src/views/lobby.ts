import type { PublicRoomSummary } from "@dudl/shared";
import { byId, createEl } from "../dom";
import { createAvatar } from "./avatar";

export interface LobbyHandlers {
  onCreate(nickname: string): void;
  onJoin(nickname: string, code: string, spectate?: boolean): void;
}

const view = byId<HTMLElement>("lobby-view");
const form = byId<HTMLFormElement>("lobby-form");
const nicknameInput = byId<HTMLInputElement>("nickname-input");
const codeInput = byId<HTMLInputElement>("code-input");
const createButton = byId<HTMLButtonElement>("create-button");
const joinButton = byId<HTMLButtonElement>("join-button");
const watchButton = byId<HTMLButtonElement>("watch-button");
const errorEl = byId<HTMLParagraphElement>("lobby-error");
const publicList = byId<HTMLUListElement>("public-room-list");
const publicEmpty = byId<HTMLParagraphElement>("public-rooms-empty");
const wakeNotice = byId<HTMLParagraphElement>("wake-notice");
const avatarPreview = byId<HTMLSpanElement>("avatar-preview");

/** Shows the face the current nickname will get in the game. */
function updateAvatarPreview(): void {
  const name = nicknameInput.value.trim();
  avatarPreview.replaceChildren(createAvatar(name || "?", "avatar large"));
}

/** Seconds without a connection before the "waking up" notice appears. */
const WAKE_NOTICE_DELAY_MS = 3000;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;

let busy = false;
let online = false;
let lobbyHandlers: LobbyHandlers | null = null;

function syncButtons(): void {
  const disabled = busy || !online;
  createButton.disabled = disabled;
  joinButton.disabled = disabled;
  watchButton.disabled = disabled;
  for (const button of publicList.querySelectorAll<HTMLButtonElement>("button")) {
    button.disabled = disabled || button.dataset.full === "true";
  }
}

const PHASE_LABELS: Record<PublicRoomSummary["phase"], (room: PublicRoomSummary) => string> = {
  lobby: () => "Waiting to start",
  choosing: (r) => `Round ${r.round} of ${r.totalRounds}`,
  drawing: (r) => `Round ${r.round} of ${r.totalRounds}`,
  reveal: (r) => `Round ${r.round} of ${r.totalRounds}`,
  gameOver: () => "Game over",
};

/** Shows the public rooms pushed by the server. Joining uses the nickname typed above. */
export function renderPublicRooms(rooms: PublicRoomSummary[]): void {
  publicEmpty.hidden = rooms.length > 0;
  publicList.replaceChildren(
    ...rooms.map((room) => {
      const li = createEl("li", { className: "public-room" });
      const info = createEl("div", { className: "public-room-info" });
      const watching = room.spectatorCount > 0 ? ` · ${room.spectatorCount} watching` : "";
      info.append(
        createEl("span", { className: "public-room-host", text: `${room.hostName}'s room` }),
        createEl("span", {
          className: "public-room-meta",
          text: `${room.playerCount}/${room.maxPlayers} players${watching} · ${PHASE_LABELS[room.phase](room)}`,
        }),
      );
      const actions = createEl("div", { className: "public-room-actions" });
      const playersFull = room.playerCount >= room.maxPlayers;
      const watchersFull = room.spectatorCount >= room.maxSpectators;
      actions.append(
        roomButton(room.code, playersFull ? "Full" : "Join", "button", playersFull, false),
        roomButton(room.code, "Watch", "button ghost", watchersFull, true),
      );
      li.append(info, actions);
      return li;
    }),
  );
}

function roomButton(code: string, label: string, className: string, full: boolean, spectate: boolean): HTMLButtonElement {
  const button = createEl("button", { className, text: label });
  button.type = "button";
  button.dataset.full = String(full);
  button.disabled = full || busy || !online;
  button.addEventListener("click", () => {
    codeInput.value = code;
    lobbyHandlers?.onJoin(nicknameInput.value, code, spectate);
  });
  return button;
}

export function bindLobby(handlers: LobbyHandlers): void {
  lobbyHandlers = handlers;
  nicknameInput.addEventListener("input", updateAvatarPreview);
  updateAvatarPreview();
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handlers.onCreate(nicknameInput.value);
  });

  joinButton.addEventListener("click", () => {
    handlers.onJoin(nicknameInput.value, codeInput.value);
  });

  watchButton.addEventListener("click", () => {
    handlers.onJoin(nicknameInput.value, codeInput.value, true);
  });

  codeInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!joinButton.disabled) handlers.onJoin(nicknameInput.value, codeInput.value);
    }
  });

  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.toUpperCase();
  });
}

export function showLobby(message?: string): void {
  view.hidden = false;
  document.body.dataset.view = "lobby";
  setLobbyError(message ?? null);
  (nicknameInput.value ? codeInput : nicknameInput).focus();
}

export function hideLobby(): void {
  view.hidden = true;
  document.body.dataset.view = "room";
}

export function prefillLobby(values: { nickname?: string; code?: string }): void {
  if (values.nickname) nicknameInput.value = values.nickname;
  updateAvatarPreview();
  if (values.code) codeInput.value = values.code;
}

export function setLobbyError(message: string | null): void {
  errorEl.hidden = !message;
  errorEl.textContent = message ?? "";
}

export function setLobbyBusy(value: boolean): void {
  busy = value;
  syncButtons();
}

export function setLobbyOnline(value: boolean): void {
  online = value;
  syncButtons();
  // A free-tier server sleeps when idle; explain the wait instead of looking broken.
  if (value) {
    if (wakeTimer) clearTimeout(wakeTimer);
    wakeTimer = null;
    wakeNotice.hidden = true;
  } else {
    wakeTimer ??= setTimeout(() => (wakeNotice.hidden = false), WAKE_NOTICE_DELAY_MS);
  }
}
