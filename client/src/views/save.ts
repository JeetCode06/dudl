import type { DrawingBoard } from "../canvas/board";
import { byId } from "../dom";

const saveButton = byId<HTMLButtonElement>("save-drawing");

/** Lower-case letters, digits and hyphens only, so the name is safe on every system. */
function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Lets anyone save the current drawing as a PNG. `describe` supplies the room
 * code and, once revealed, the word for the file name.
 */
export function bindSave(board: DrawingBoard, describe: () => { roomCode: string; word: string | null }): void {
  const updateVisibility = () => (saveButton.hidden = board.getStrokes().length === 0);
  board.onChange(updateVisibility);
  updateVisibility();

  saveButton.addEventListener("click", async () => {
    saveButton.disabled = true;
    try {
      const blob = await board.exportPng();
      const { roomCode, word } = describe();
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      const name = ["dudl", word ? slug(word) : slug(roomCode), stamp].filter(Boolean).join("-");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${name}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      saveButton.disabled = false;
    }
  });
}
