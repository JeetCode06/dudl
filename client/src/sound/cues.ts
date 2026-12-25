import type { ChatMessage, RoomState } from "@dudl/shared";
import type { SoundName } from "./synth";

/** Seconds left at which the countdown starts ticking. */
const TICK_FROM_SECONDS = 10;

/** Sounds to play when the room state changes from `prev` to `next`. */
export function cuesForStateChange(prev: RoomState | null, next: RoomState, selfId: string): SoundName[] {
  if (!prev || prev.code !== next.code) return [];
  const cues: SoundName[] = [];

  const known = new Set(prev.players.map((p) => p.id));
  if (next.players.some((p) => !known.has(p.id))) cues.push("join");

  const before = prev.game;
  const after = next.game;
  const newPhase = before.phase !== after.phase || before.turnId !== after.turnId;
  if (newPhase) {
    if (after.phase === "choosing" && after.drawerId === selfId) cues.push("yourTurn");
    if (after.phase === "drawing") cues.push("turnStart");
    if (after.phase === "reveal") cues.push("turnEnd");
    if (after.phase === "gameOver") cues.push("gameOver");
  } else if (after.drawerId === selfId && (after.reactions?.likes ?? 0) > (before.reactions?.likes ?? 0)) {
    cues.push("liked");
  }
  return cues;
}

export function cueForChat(message: ChatMessage, selfId: string): SoundName | null {
  if (message.kind === "correct") return message.playerId === selfId ? "correctSelf" : "correctOther";
  if (message.kind === "close") return "close";
  return null;
}

/** The countdown ticks during the last seconds of a drawing turn. */
export function cueForSecond(state: RoomState | null, secondsLeft: number): SoundName | null {
  if (state?.game.phase !== "drawing") return null;
  return secondsLeft > 0 && secondsLeft <= TICK_FROM_SECONDS ? "tick" : null;
}
