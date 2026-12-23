import { CHAT_MAX_LENGTH, sanitizeChatText, type ChatMessage, type RoomState } from "@dudl/shared";
import { byId, createEl } from "../dom";

const MAX_RENDERED_MESSAGES = 200;

const log = byId<HTMLOListElement>("chat-log");
const form = byId<HTMLFormElement>("chat-form");
const input = byId<HTMLInputElement>("chat-input");

export function bindChat(onSend: (text: string) => void): void {
  input.maxLength = CHAT_MAX_LENGTH;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = sanitizeChatText(input.value);
    if (!text) return;
    onSend(text);
    input.value = "";
  });
}

export function clearChat(): void {
  log.replaceChildren();
  input.value = "";
}

/** Adapts the input hint to what a message will do right now. */
export function updateChatInput(state: RoomState, selfId: string, online: boolean): void {
  const { phase, drawerId, guessedIds } = state.game;
  const spectating = state.players.find((p) => p.id === selfId)?.role === "spectator";
  const drawing = phase === "drawing";
  const knowsWord = drawing && !spectating && (drawerId === selfId || guessedIds.includes(selfId));
  const guessing = drawing && !spectating && !knowsWord;

  input.placeholder = spectating
    ? "Chat (spectators can't guess)…"
    : knowsWord
      ? "Only players who guessed will see this"
      : guessing
        ? "Type your guess…"
        : "Type a message…";
  form.dataset.mode = knowsWord ? "guessed" : guessing ? "guess" : "chat";
  input.disabled = !online;
}

export function appendChatMessage(message: ChatMessage, selfId: string): void {
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 48;

  log.append(renderMessage(message, selfId));
  while (log.childElementCount > MAX_RENDERED_MESSAGES) log.firstElementChild?.remove();

  if (nearBottom) log.scrollTop = log.scrollHeight;
}

function renderMessage(message: ChatMessage, selfId: string): HTMLLIElement {
  switch (message.kind) {
    case "player": {
      const li = createEl("li", { className: "chat-msg" });
      if (message.scope === "guessed") li.classList.add("scope-guessed");
      if (message.playerId === selfId) li.classList.add("is-self");
      li.append(
        createEl("span", { className: "chat-author", text: message.nickname }),
        createEl("span", { className: "chat-text", text: message.text }),
      );
      return li;
    }
    case "correct":
      return createEl("li", {
        className: "chat-msg correct",
        text: message.playerId === selfId ? "You guessed the word!" : `${message.nickname} guessed the word!`,
      });
    case "close":
      return createEl("li", { className: "chat-msg close", text: message.text });
    case "system":
      return createEl("li", { className: `chat-msg system tone-${message.tone}`, text: message.text });
  }
}
