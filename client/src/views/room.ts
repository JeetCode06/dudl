import type { PlayerPublic, PlayerRole, RoomState } from "@dudl/shared";
import { MAX_PLAYERS_PER_ROOM } from "@dudl/shared";
import { byId, createEl } from "../dom";
import { createAvatar } from "./avatar";

export interface RoomHandlers {
  onLeave(): void;
  onKick(playerId: string): void;
  onMakeHost(playerId: string): void;
  onSetRole(role: PlayerRole): void;
}

const view = byId<HTMLElement>("room-view");
const codeEl = byId<HTMLHeadingElement>("room-title");
const playerList = byId<HTMLUListElement>("player-list");
const playerCount = byId<HTMLSpanElement>("player-count");
const spectatorSection = byId<HTMLDivElement>("spectators");
const spectatorList = byId<HTMLUListElement>("spectator-list");
const spectatorCount = byId<HTMLSpanElement>("spectator-count");
const roleButton = byId<HTMLButtonElement>("role-button");
const copyButton = byId<HTMLButtonElement>("copy-link-button");
const leaveButton = byId<HTMLButtonElement>("leave-button");
const inviteFallback = byId<HTMLInputElement>("invite-fallback");
const reconnectBanner = byId<HTMLParagraphElement>("reconnect-banner");

let currentCode = "";
let handlers: RoomHandlers | null = null;
let lastRender: { state: RoomState; selfId: string } | null = null;
/** Previous scores and guessers, so only real changes are animated (rows are rebuilt on every update). */
let previousScores = new Map<string, number>();
let previousGuessed = new Set<string>();
let previousTurnId = -1;
/** Kicking takes two clicks; the first arms the button for a few seconds. */
let armedKick: { playerId: string; timer: ReturnType<typeof setTimeout> } | null = null;

function inviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ room: code }).toString();
  url.hash = "";
  return url.toString();
}

async function copyInviteLink(): Promise<void> {
  const link = inviteLink(currentCode);
  try {
    await navigator.clipboard.writeText(link);
    copyButton.classList.add("copied");
    setTimeout(() => copyButton.classList.remove("copied"), 1500);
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
  roleButton.addEventListener("click", () => {
    const role = roleButton.dataset.target as PlayerRole | undefined;
    if (role) roomHandlers.onSetRole(role);
  });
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
  previousScores = new Map();
  previousGuessed = new Set();
  previousTurnId = -1;
  disarmKick();
}

export function renderRoom(state: RoomState, selfId: string): void {
  lastRender = { state, selfId };
  currentCode = state.code;
  const selfIsHost = state.hostId === selfId;
  codeEl.textContent = state.code;

  const players = state.players.filter((p) => p.role === "player");
  const spectators = state.players.filter((p) => p.role === "spectator");
  playerCount.textContent = `${players.length}/${MAX_PLAYERS_PER_ROOM}`;

  const self = state.players.find((p) => p.id === selfId);
  const spectating = self?.role === "spectator";
  const roomFull = players.length >= MAX_PLAYERS_PER_ROOM;
  roleButton.textContent = spectating ? "Play" : "Watch";
  roleButton.dataset.target = spectating ? "player" : "spectator";
  roleButton.disabled = spectating && roomFull;
  roleButton.title = spectating
    ? roomFull
      ? "The room is full of players"
      : "Join the game as a player"
    : "Stop playing and watch instead";

  spectatorSection.hidden = spectators.length === 0;
  spectatorCount.textContent = String(spectators.length);
  spectatorList.replaceChildren(...spectators.map((s) => renderSpectator(s, selfId, selfIsHost)));

  const { phase, drawerId, guessedIds, turnId } = state.game;
  const sameTurn = turnId === previousTurnId;
  // Highest score first; Array.prototype.sort is stable, so ties keep join order.
  const ranked = [...players].sort((a, b) => b.score - a.score);

  const items = ranked.map((player, index) => {
    const li = createEl("li", { className: "player" });
    if (player.id === selfId) li.classList.add("is-self");
    if (!player.connected) li.classList.add("is-offline");
    if ((phase === "drawing" || phase === "reveal") && guessedIds.includes(player.id)) {
      li.classList.add("has-guessed");
      if (sameTurn && !previousGuessed.has(player.id)) li.classList.add("just-guessed");
    }

    const rank = index > 0 && ranked[index - 1]!.score === player.score ? null : index + 1;
    li.append(createEl("span", { className: "player-rank", text: rank && phase !== "lobby" ? `#${rank}` : "" }));
    li.append(createAvatar(player.nickname));
    li.append(createEl("span", { className: "player-name", text: player.nickname }));

    const badges = createEl("span", { className: "badges" });
    if (player.id === drawerId && (phase === "choosing" || phase === "drawing")) {
      badges.append(createEl("span", { className: "badge drawing", text: "Drawing" }));
    }
    if (player.isHost) badges.append(createEl("span", { className: "badge host", text: "Host" }));
    if (player.id === selfId) badges.append(createEl("span", { className: "badge", text: "You" }));
    if (!player.connected) badges.append(createEl("span", { className: "badge offline", text: "Offline" }));
    li.append(badges);

    li.append(...renderScore(player.score, previousScores.get(player.id)));
    if (selfIsHost && player.id !== selfId) {
      li.tabIndex = 0;
      li.append(hostActions(player.id, player.connected));
    }
    return li;
  });

  playerList.replaceChildren(...items);

  previousScores = new Map(state.players.map((p) => [p.id, p.score]));
  previousGuessed = new Set(guessedIds);
  previousTurnId = turnId;
}

/** A score that went up since the last render gets a bump and a floating "+N" in the row's corner. */
function renderScore(score: number, previous: number | undefined): HTMLElement[] {
  const el = createEl("span", { className: "player-score", text: `${score} pts` });
  if (previous === undefined || score <= previous) return [el];
  el.classList.add("bumped");
  const gain = createEl("span", { className: "score-gain", text: `+${score - previous}` });
  gain.setAttribute("aria-hidden", "true");
  return [el, gain];
}

function renderSpectator(spectator: PlayerPublic, selfId: string, selfIsHost: boolean): HTMLLIElement {
  const li = createEl("li", { className: "player" });
  if (spectator.id === selfId) li.classList.add("is-self");
  if (!spectator.connected) li.classList.add("is-offline");
  li.append(createAvatar(spectator.nickname, "avatar small"));
  li.append(createEl("span", { className: "player-name", text: spectator.nickname }));

  const badges = createEl("span", { className: "badges" });
  if (spectator.isHost) badges.append(createEl("span", { className: "badge host", text: "Host" }));
  if (spectator.id === selfId) badges.append(createEl("span", { className: "badge", text: "You" }));
  if (!spectator.connected) badges.append(createEl("span", { className: "badge offline", text: "Offline" }));
  li.append(badges);

  if (selfIsHost && spectator.id !== selfId) {
    li.tabIndex = 0;
    li.append(hostActions(spectator.id, spectator.connected));
  }
  return li;
}
