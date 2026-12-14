const NICKNAME_KEY = "dudl:nickname";

// localStorage can throw (private mode, disabled storage); treat it as optional.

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
