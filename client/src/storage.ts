const NICKNAME_KEY = "dudl:nickname";
const SEAT_KEY = "dudl:seat";

// Browser storage can throw (private mode, disabled storage); treat it as optional.

export function loadNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    /* storage unavailable */
  }
}

/** The room seat this tab holds, used to rejoin after a refresh. */
export interface SavedSeat {
  code: string;
  token: string;
}

// sessionStorage is per tab and survives a refresh, so two tabs can be two
// different players while each tab can still reclaim its own seat.

export function loadSeat(): SavedSeat | null {
  try {
    const raw = sessionStorage.getItem(SEAT_KEY);
    if (!raw) return null;
    const seat: unknown = JSON.parse(raw);
    if (
      typeof seat === "object" &&
      seat !== null &&
      typeof (seat as SavedSeat).code === "string" &&
      typeof (seat as SavedSeat).token === "string"
    ) {
      return seat as SavedSeat;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSeat(seat: SavedSeat): void {
  try {
    sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
  } catch {
    /* storage unavailable */
  }
}

export function clearSeat(): void {
  try {
    sessionStorage.removeItem(SEAT_KEY);
  } catch {
    /* storage unavailable */
  }
}
