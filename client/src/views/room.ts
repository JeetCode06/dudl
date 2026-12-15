import type { RoomState } from "@dudl/shared";
import { MAX_PLAYERS_PER_ROOM } from "@dudl/shared";
import { byId, createEl } from "../dom";

export interface RoomHandlers {
  onLeave(): void;
}

const view = byId<HTMLElement>("room-view");
const codeEl = byId<HTMLHeadingElement>("room-title");
const playerList = byId<HTMLUListElement>("player-list");
const playerCount = byId<HTMLSpanElement>("player-count");
const copyButton = byId<HTMLButtonElement>("copy-link-button");
const leaveButton = byId<HTMLButtonElement>("leave-button");
const inviteFallback = byId<HTMLInputElement>("invite-fallback");

let currentCode = "";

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

export function bindRoom(handlers: RoomHandlers): void {
  copyButton.addEventListener("click", () => void copyInviteLink());
  leaveButton.addEventListener("click", () => handlers.onLeave());
}

export function showRoom(state: RoomState, selfId: string): void {
  view.hidden = false;
  inviteFallback.hidden = true;
  renderRoom(state, selfId);
}

export function hideRoom(): void {
  view.hidden = true;
}

export function renderRoom(state: RoomState, selfId: string): void {
  currentCode = state.code;
  codeEl.textContent = state.code;
  playerCount.textContent = `${state.players.length}/${MAX_PLAYERS_PER_ROOM}`;

  const { phase, drawerId, guessedIds } = state.game;
  // Highest score first; Array.prototype.sort is stable, so ties keep join order.
  const ranked = [...state.players].sort((a, b) => b.score - a.score);

  const items = ranked.map((player, index) => {
    const li = createEl("li", { className: "player" });
    if (player.id === selfId) li.classList.add("is-self");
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
    li.append(badges);

    li.append(createEl("span", { className: "player-score", text: `${player.score} pts` }));
    return li;
  });

  playerList.replaceChildren(...items);
}
