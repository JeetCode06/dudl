import { BRUSH_SIZES, PALETTE, type DrawTool } from "@dudl/shared";
import type { DrawingBoard } from "../canvas/board";
import type { HistoryControls } from "../canvas/sync";
import { byId, createEl } from "../dom";

const paletteEl = byId<HTMLDivElement>("palette");
const customColor = byId<HTMLInputElement>("custom-color");
const sizesEl = byId<HTMLDivElement>("brush-sizes");
const toolButtons: Record<DrawTool, HTMLButtonElement> = {
  brush: byId("tool-brush"),
  eraser: byId("tool-eraser"),
  fill: byId("tool-fill"),
};
const undoButton = byId<HTMLButtonElement>("undo");
const redoButton = byId<HTMLButtonElement>("redo");
const clearButton = byId<HTMLButtonElement>("clear-canvas");

const swatches: HTMLButtonElement[] = [];
const sizeButtons: HTMLButtonElement[] = [];

const TOOL_KEYS: Record<string, DrawTool> = { b: "brush", e: "eraser", f: "fill" };

/** True while the user is typing somewhere, so single-letter shortcuts must not fire. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/** Builds the toolbar controls and connects them to a drawing board. */
export function bindToolbar(board: DrawingBoard, history: HistoryControls): void {
  function sync(): void {
    const { tool, color, size } = board.getSettings();
    for (const swatch of swatches) {
      swatch.setAttribute("aria-pressed", String(tool !== "eraser" && swatch.dataset.color === color));
    }
    for (const button of sizeButtons) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.size) === size));
    }
    for (const [name, button] of Object.entries(toolButtons)) {
      button.setAttribute("aria-pressed", String(tool === name));
    }
    customColor.value = color;
  }

  function syncHistory(): void {
    undoButton.disabled = !history.canUndo();
    redoButton.disabled = !history.canRedo();
  }

  function selectColor(color: string): void {
    board.setColor(color);
    // Picking a colour while erasing switches back to the brush; the fill tool keeps filling.
    if (board.getSettings().tool === "eraser") board.setTool("brush");
    sync();
  }

  function selectTool(tool: DrawTool): void {
    board.setTool(tool);
    sync();
  }

  for (const { name, hex } of PALETTE) {
    const swatch = createEl("button", { className: "swatch" });
    swatch.type = "button";
    swatch.dataset.color = hex;
    swatch.style.backgroundColor = hex;
    swatch.title = name;
    swatch.setAttribute("aria-label", name);
    swatch.addEventListener("click", () => selectColor(hex));
    swatches.push(swatch);
  }
  paletteEl.replaceChildren(...swatches);

  for (const size of BRUSH_SIZES) {
    const button = createEl("button", { className: "size-option" });
    button.type = "button";
    button.dataset.size = String(size);
    button.title = `Brush size ${size}`;
    button.setAttribute("aria-label", `Brush size ${size}`);
    const dot = createEl("span", { className: "size-dot" });
    // Preview scaled down so the largest size still fits the button.
    const preview = Math.max(4, Math.round((size / BRUSH_SIZES[BRUSH_SIZES.length - 1]!) * 24));
    dot.style.width = dot.style.height = `${preview}px`;
    button.append(dot);
    button.addEventListener("click", () => {
      board.setSize(size);
      if (board.getSettings().tool === "fill") board.setTool("brush");
      sync();
    });
    sizeButtons.push(button);
  }
  sizesEl.replaceChildren(...sizeButtons);

  customColor.addEventListener("input", () => selectColor(customColor.value));
  for (const [name, button] of Object.entries(toolButtons)) {
    button.addEventListener("click", () => selectTool(name as DrawTool));
  }
  undoButton.addEventListener("click", () => history.undo());
  redoButton.addEventListener("click", () => history.redo());
  clearButton.addEventListener("click", () => board.clearAndNotify());

  // Keyboard shortcuts, only while this player may draw and is not typing.
  document.addEventListener("keydown", (event) => {
    if (!board.isEnabled || isTyping(event.target)) return;
    const key = event.key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;

    if (mod && key === "z" && !event.shiftKey) history.undo();
    else if (mod && (key === "y" || (key === "z" && event.shiftKey))) history.redo();
    else if (!mod && !event.altKey && TOOL_KEYS[key]) selectTool(TOOL_KEYS[key]!);
    else return;
    event.preventDefault();
  });

  history.onChange(syncHistory);
  sync();
  syncHistory();
}
