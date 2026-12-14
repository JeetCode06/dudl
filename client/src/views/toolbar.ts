import { BRUSH_SIZES, PALETTE, type DrawTool } from "@dudl/shared";
import type { DrawingBoard } from "../canvas/board";
import { byId, createEl } from "../dom";

const paletteEl = byId<HTMLDivElement>("palette");
const customColor = byId<HTMLInputElement>("custom-color");
const sizesEl = byId<HTMLDivElement>("brush-sizes");
const brushButton = byId<HTMLButtonElement>("tool-brush");
const eraserButton = byId<HTMLButtonElement>("tool-eraser");
const clearButton = byId<HTMLButtonElement>("clear-canvas");

const swatches: HTMLButtonElement[] = [];
const sizeButtons: HTMLButtonElement[] = [];

/** Builds the toolbar controls and connects them to a drawing board. */
export function bindToolbar(board: DrawingBoard): void {
  function sync(): void {
    const { tool, color, size } = board.getSettings();
    for (const swatch of swatches) {
      swatch.setAttribute("aria-pressed", String(tool === "brush" && swatch.dataset.color === color));
    }
    for (const button of sizeButtons) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.size) === size));
    }
    brushButton.setAttribute("aria-pressed", String(tool === "brush"));
    eraserButton.setAttribute("aria-pressed", String(tool === "eraser"));
    customColor.value = color;
  }

  function selectColor(color: string): void {
    board.setColor(color);
    board.setTool("brush"); // picking a colour implies drawing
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
      sync();
    });
    sizeButtons.push(button);
  }
  sizesEl.replaceChildren(...sizeButtons);

  customColor.addEventListener("input", () => selectColor(customColor.value));
  brushButton.addEventListener("click", () => selectTool("brush"));
  eraserButton.addEventListener("click", () => selectTool("eraser"));
  clearButton.addEventListener("click", () => board.clearAndNotify());

  sync();
}
