import type { PublicRoomSummary } from "@dudl/shared";
import { byId, createEl } from "../dom";

export interface LobbyHandlers {
  onCreate(nickname: string): void;
  onJoin(nickname: string, code: string): void;
}

const view = byId<HTMLElement>("lobby-view");
const form = byId<HTMLFormElement>("lobby-form");
const nicknameInput = byId<HTMLInputElement>("nickname-input");
const codeInput = byId<HTMLInputElement>("code-input");
const createButton = byId<HTMLButtonElement>("create-button");
const joinButton = byId<HTMLButtonElement>("join-button");
const errorEl = byId<HTMLParagraphElement>("lobby-error");
const publicList = byId<HTMLUListElement>("public-room-list");
const publicEmpty = byId<HTMLParagraphElement>("public-rooms-empty");

let busy = false;
let online = false;
let lobbyHandlers: LobbyHandlers | null = null;

function syncButtons(): void {
  const disabled = busy || !online;
  createButton.disabled = disabled;
  joinButton.disabled = disabled;
  for (const button of publicList.querySelectorAll("button")) button.disabled = disabled;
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
      info.append(
        createEl("span", { className: "public-room-host", text: `${room.hostName}'s room` }),
        createEl("span", {
          className: "public-room-meta",
          text: `${room.playerCount}/${room.maxPlayers} players · ${PHASE_LABELS[room.phase](room)}`,
        }),
      );
      const join = createEl("button", { className: "button", text: "Join" });
      join.type = "button";
      join.disabled = busy || !online;
      join.addEventListener("click", () => {
        codeInput.value = room.code;
        lobbyHandlers?.onJoin(nicknameInput.value, room.code);
      });
      li.append(info, join);
      return li;
    }),
  );
}

export function bindLobby(handlers: LobbyHandlers): void {
  lobbyHandlers = handlers;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handlers.onCreate(nicknameInput.value);
  });

  joinButton.addEventListener("click", () => {
    handlers.onJoin(nicknameInput.value, codeInput.value);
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
  setLobbyError(message ?? null);
  (nicknameInput.value ? codeInput : nicknameInput).focus();
}

export function hideLobby(): void {
  view.hidden = true;
}

export function prefillLobby(values: { nickname?: string; code?: string }): void {
  if (values.nickname) nicknameInput.value = values.nickname;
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
}
