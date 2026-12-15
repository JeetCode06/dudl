export const CHAT_MAX_LENGTH = 100;

export type ChatMessage =
  /**
   * A player's message. scope "guessed" means it was only delivered to the
   * drawer and players who have already guessed the word.
   */
  | { id: string; kind: "player"; playerId: string; nickname: string; text: string; scope: "all" | "guessed" }
  /** Announces a correct guess without revealing the guess itself. */
  | { id: string; kind: "correct"; playerId: string; nickname: string }
  /** Private hint to a guesser that their guess was nearly right. */
  | { id: string; kind: "close"; text: string }
  | { id: string; kind: "system"; text: string; tone: "info" | "success" | "warning" };

/** Trims and collapses whitespace, strips control characters and enforces the length limit. */
export function sanitizeChatText(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_MAX_LENGTH);
  return text.length > 0 ? text : null;
}
