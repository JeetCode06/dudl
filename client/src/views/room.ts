import type { RoomState } from "@dudl/shared";
import { MAX_PLAYERS_PER_ROOM } from "@dudl/shared";
import { byId, createEl } from "../dom";

export interface RoomHandlers {
  onLeave(): void;
  onKick(playerId: string): void;
  onMakeHost(playerId: string): void;
}

const view = byId<HTMLElement>("room-view");
const codeEl = byId<HTMLHeadingElement>("room-title");
const playerList = byId<HTMLUListElement>("player-list");
const playerCount = byId<HTMLSpanElement>("player-count");
const copyButton = byId<HTMLButtonElement>("copy-link-button");
const leaveButton = byId<HTMLButtonElement>("leave-button");
const inviteFallback = byId<HTMLInputElement>("invite-fallback");
const reconnectBanner = byId<HTMLParagraphElement>("reconnect-banner");

let currentCode = "";
let handlers: RoomHandlers | null = null;
let lastRender: { state: RoomState; selfId: string } | null = null;
/** Kicking takes two clicks; the first arms the button for a few seconds. */
let armedKick: { playerId: string; timer: ReturnType<typeof setTimeout> } | null = null;

export function inviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ room: code }).toString();
  url.hash = "";
  return url.toString();
}

async function copyInviteLink(): Promise<void> {
  const link = inviteLink(currentCode);
  try {
    await navigator.clipboard.writeText(link);
    copyButton.textContent = "Copied!";
    setTimeout(() => (copyButton.textContent = "Copy invite link"), 1500);
  } catch {
    // Clipboard API requires a secure context (HTTPS or localhost).
    inviteFallback.value = link;
    inviteFallback.hidden = false;
    inviteFallback.select();
  }
}

export function bindRoom(roomHandlers: RoomHandlers): void {
  handlers = roomHandlers;
  copyButton.addEventListener("click", () => void copyInviteLink());
  leaveButton.addEventListener("click", () => roomHandlers.onLeave());
}

export function setReconnecting(reconnecting: boolean): void {
  reconnectBanner.hidden = !reconnecting;
}

function rerender(): void {
  if (lastRender) renderRoom(lastRender.state, lastRender.selfId);
}

function disarmKick(): void {
  if (armedKick) clearTimeout(armedKick.timer);
  armedKick = null;
}

function requestKick(playerId: string): void {
  if (armedKick?.playerId === playerId) {
    disarmKick();
    handlers?.onKick(playerId);
    return;
  }
  disarmKick();
  armedKick = { playerId, timer: setTimeout(() => (disarmKick(), rerender()), 3000) };
  rerender();
}

function hostActions(playerId: string, connected: boolean): HTMLElement {
  const actions = createEl("span", { className: "player-actions" });

  const makeHost = createEl("button", { className: "link-button", text: "Make host" });
  makeHost.type = "button";
  makeHost.disabled = !connected;
  makeHost.addEventListener("click", () => handlers?.onMakeHost(playerId));

  const armed = armedKick?.playerId === playerId;
  const kick = createEl("button", { className: `link-button danger${armed ? " armed" : ""}`, text: armed ? "Confirm kick" : "Kick" });
  kick.type = "button";
  kick.addEventListener("click", () => requestKick(playerId));

  actions.append(makeHost, kick);
  return actions;
}

export function showRoom(state: RoomState, selfId: string): void {
  view.hidden = false;
  inviteFallback.hidden = true;
  renderRoom(state, selfId);
}

export function hideRoom(): void {
  view.hidden = true;
  reconnectBanner.hidden = true;
  lastRender = null;
  disarmKick();
}

export function renderRoom(state: RoomState, selfId: string): void {
  lastRender = { state, selfId };
  currentCode = state.code;
  const selfIsHost = state.hostId === selfId;
  codeEl.textContent = state.code;
  playerCount.textContent = `${state.players.length}/${MAX_PLAYERS_PER_ROOM}`;

  const { phase, drawerId, guessedIds } = state.game;
  // Highest score first; Array.prototype.sort is stable, so ties keep join order.
  const ranked = [...state.players].sort((a, b) => b.score - a.score);

  const items = ranked.map((player, index) => {
    const li = createEl("li", { className: "player" });
    if (player.id === selfId) li.classList.add("is-self");
    if (!player.connected) li.classList.add("is-offline");
    if ((phase === "drawing" || phase === "reveal") && guessedIds.includes(player.id)) li.classList.add("has-guessed");

    const rank = index > 0 && ranked[index - 1]!.score === player.score ? null : index + 1;
    li.append(createEl("span", { className: "player-rank", text: rank && phase !== "lobby" ? `#${rank}` : "" }));
    li.append(createEl("span", { className: "player-name", text: player.nickname }));

    const badges = createEl("span", { className: "badges" });
    if (player.id === drawerId && (phase === "choosing" || phase === "drawing")) {
      badges.append(createEl("span", { className: "badge drawing", text: "Drawing" }));
    }
    if (player.isHost) badges.append(createEl("span", { className: "badge host", text: "Host" }));
    if (player.id === selfId) badges.append(createEl("span", { className: "badge", text: "You" }));
    if (!player.connected) badges.append(createEl("span", { className: "badge offline", text: "Offline" }));
    li.append(badges);

    li.append(createEl("span", { className: "player-score", text: `${player.score} pts` }));
    if (selfIsHost && player.id !== selfId) li.append(hostActions(player.id, player.connected));
    return li;
  });

  playerList.replaceChildren(...items);
}
