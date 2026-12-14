import { byId } from "../dom";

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

let busy = false;
let online = false;

function syncButtons(): void {
  const disabled = busy || !online;
  createButton.disabled = disabled;
  joinButton.disabled = disabled;
}

export function bindLobby(handlers: LobbyHandlers): void {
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
