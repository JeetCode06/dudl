import type { ChatMessage } from "@dudl/shared";

let sequence = 0;

/** Unique, increasing id for chat messages (unique per server process). */
export function nextMessageId(): string {
  sequence += 1;
  return sequence.toString(36);
}

export function systemMessage(text: string, tone: Extract<ChatMessage, { kind: "system" }>["tone"] = "info"): ChatMessage {
  return { id: nextMessageId(), kind: "system", text, tone };
}
