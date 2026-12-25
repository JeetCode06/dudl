import type { Reaction, RoomState } from "@dudl/shared";
import { byId } from "../dom";

const group = byId<HTMLDivElement>("reactions");
const buttons: Record<Reaction, HTMLButtonElement> = {
  like: byId<HTMLButtonElement>("react-like"),
  dislike: byId<HTMLButtonElement>("react-dislike"),
};
const LABELS: Record<Reaction, string> = { like: "Like this drawing", dislike: "Dislike this drawing" };

let turnId = -1;
/** This player's rating of the current turn's drawing. */
let mine: Reaction | null = null;
let shown: Record<Reaction, number> = { like: 0, dislike: 0 };

/** Clicking a rating sets it; clicking it again takes it back. */
export function bindReactions(onReact: (reaction: Reaction | null) => void): void {
  for (const reaction of ["like", "dislike"] as const) {
    buttons[reaction].addEventListener("click", () => {
      mine = mine === reaction ? null : reaction;
      updatePressed();
      onReact(mine);
    });
  }
}

/** Shows the ratings on the board while drawing and on the reveal. The drawer sees them but cannot rate. */
export function renderReactions(state: RoomState, selfId: string): void {
  const { game } = state;
  const counts = game.reactions;
  group.hidden = counts === null;
  if (!counts) return;

  if (game.turnId !== turnId) {
    turnId = game.turnId;
    mine = null;
    shown = { like: 0, dislike: 0 };
  }
  const isDrawer = game.drawerId === selfId;
  const next: Record<Reaction, number> = { like: counts.likes, dislike: counts.dislikes };
  for (const reaction of ["like", "dislike"] as const) {
    const el = buttons[reaction];
    el.disabled = isDrawer;
    el.querySelector(".reaction-count")!.textContent = String(next[reaction]);
    el.setAttribute("aria-label", `${isDrawer ? "Your drawing: " : `${LABELS[reaction]}: `}${next[reaction]}`);
    if (next[reaction] > shown[reaction]) bump(el);
  }
  shown = next;
  updatePressed();
}

function updatePressed(): void {
  for (const reaction of ["like", "dislike"] as const) {
    buttons[reaction].setAttribute("aria-pressed", String(mine === reaction));
  }
}

function bump(el: HTMLElement): void {
  el.classList.remove("bump");
  void el.offsetWidth; // restart the animation
  el.classList.add("bump");
}
