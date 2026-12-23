import { LEADERBOARD_DEFAULT_LIMIT, type LeaderboardEntry, type LeaderboardResponse } from "@dudl/shared";
import { byId, createEl } from "../dom";
import { SERVER_URL } from "../socket";

const table = byId<HTMLTableElement>("leaderboard-table");
const body = byId<HTMLTableSectionElement>("leaderboard-body");
const status = byId<HTMLParagraphElement>("leaderboard-status");
const nicknameInput = byId<HTMLInputElement>("nickname-input");

let inFlight: AbortController | null = null;
let entries: LeaderboardEntry[] = [];

/** Fetches the all-time leaderboard from the server's HTTP API. A newer request cancels an older one. */
export async function loadLeaderboard(): Promise<void> {
  inFlight?.abort();
  const controller = new AbortController();
  inFlight = controller;
  if (entries.length === 0) setStatus("Loading…");

  try {
    const res = await fetch(`${SERVER_URL}/api/leaderboard?limit=${LEADERBOARD_DEFAULT_LIMIT}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as LeaderboardResponse;
    entries = data.entries;
    render();
  } catch (err) {
    if (controller.signal.aborted) return;
    console.warn("[leaderboard]", err);
    if (entries.length === 0) setStatus("Couldn't load the leaderboard.");
  } finally {
    if (inFlight === controller) inFlight = null;
  }
}

/** Highlights rows that match the nickname being typed. */
export function bindLeaderboard(): void {
  nicknameInput.addEventListener("input", render);
}

function render(): void {
  if (entries.length === 0) {
    setStatus("No finished games yet. Play a full game to get on the board.");
    return;
  }
  const me = nicknameInput.value.trim().toLowerCase();
  body.replaceChildren(
    ...entries.map((entry) => {
      const row = createEl("tr");
      if (me && entry.nickname.toLowerCase() === me) row.classList.add("is-self");
      row.append(
        createEl("td", { className: "rank", text: String(entry.rank) }),
        createEl("td", { className: "name", text: entry.nickname }),
        createEl("td", { className: "num", text: String(entry.wins) }),
        createEl("td", { className: "num", text: String(entry.gamesPlayed) }),
        createEl("td", { className: "num points", text: entry.totalScore.toLocaleString() }),
      );
      return row;
    }),
  );
  table.hidden = false;
  status.hidden = true;
}

function setStatus(text: string): void {
  table.hidden = true;
  status.hidden = false;
  status.textContent = text;
}
