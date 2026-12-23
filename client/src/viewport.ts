/**
 * Keeps the room view exactly as tall as the part of the screen that is
 * visible. On phones the on-screen keyboard covers part of the page; the
 * visual viewport reports the space that is left, so the layout can shrink
 * into it instead of being pushed off screen.
 */

/** Visible height below this share of the full height, while typing, means a keyboard is open. */
const KEYBOARD_RATIO = 0.78;

export function trackViewport(): void {
  const viewport = window.visualViewport;
  let fullHeight = 0;
  let lastWidth = 0;

  const update = () => {
    const height = viewport?.height ?? window.innerHeight;
    const width = window.innerWidth;
    // A new width means rotation: forget the height measured in the old orientation.
    if (width !== lastWidth) {
      lastWidth = width;
      fullHeight = 0;
    }
    fullHeight = Math.max(fullHeight, height);

    const active = document.activeElement;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
    const keyboardOpen = typing && height < fullHeight * KEYBOARD_RATIO;

    document.documentElement.style.setProperty("--app-h", `${Math.round(height)}px`);
    document.body.classList.toggle("keyboard-open", keyboardOpen);
    // Some browsers scroll the page to keep the focused field in view; the layout already fits.
    if (keyboardOpen && document.body.dataset.view === "room") window.scrollTo(0, 0);
  };

  viewport?.addEventListener("resize", update);
  window.addEventListener("resize", update);
  // The keyboard opens and closes with focus; the resize can arrive slightly later.
  for (const type of ["focusin", "focusout"] as const) {
    document.addEventListener(type, () => {
      update();
      setTimeout(update, 300);
    });
  }
  update();
}
