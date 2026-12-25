/**
 * Sound effects synthesised with the Web Audio API: each effect is a few short
 * notes from an oscillator, so there are no audio files to download or license.
 */

export type SoundName =
  | "join"
  | "yourTurn"
  | "turnStart"
  | "tick"
  | "close"
  | "correctSelf"
  | "correctOther"
  | "turnEnd"
  | "gameOver"
  | "liked";

interface Note {
  /** Frequency in Hz. */
  freq: number;
  /** Start time in seconds from the moment the sound is played. */
  at: number;
  /** Length in seconds. */
  len: number;
  type?: OscillatorType;
  gain?: number;
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, A5 = 880, B5 = 987.77, C6 = 1046.5, E6 = 1318.5;

const SOUNDS: Record<SoundName, Note[]> = {
  join: [
    { freq: E5, at: 0, len: 0.08 },
    { freq: A5, at: 0.07, len: 0.1 },
  ],
  yourTurn: [
    { freq: G5, at: 0, len: 0.1, type: "triangle" },
    { freq: B5, at: 0.11, len: 0.1, type: "triangle" },
    { freq: G5, at: 0.3, len: 0.1, type: "triangle" },
    { freq: B5, at: 0.41, len: 0.14, type: "triangle" },
  ],
  turnStart: [
    { freq: C5, at: 0, len: 0.09, type: "triangle" },
    { freq: E5, at: 0.08, len: 0.09, type: "triangle" },
    { freq: G5, at: 0.16, len: 0.16, type: "triangle" },
  ],
  tick: [{ freq: 1200, at: 0, len: 0.03, type: "square", gain: 0.04 }],
  close: [
    { freq: 440, at: 0, len: 0.07 },
    { freq: 494, at: 0.08, len: 0.09 },
  ],
  correctSelf: [
    { freq: C5, at: 0, len: 0.08, type: "triangle" },
    { freq: E5, at: 0.06, len: 0.08, type: "triangle" },
    { freq: G5, at: 0.12, len: 0.08, type: "triangle" },
    { freq: C6, at: 0.18, len: 0.25, type: "triangle" },
  ],
  correctOther: [
    { freq: A5, at: 0, len: 0.08, gain: 0.1 },
    { freq: E6, at: 0.07, len: 0.12, gain: 0.08 },
  ],
  liked: [
    { freq: G5, at: 0, len: 0.06, type: "sine", gain: 0.12 },
    { freq: C6, at: 0.05, len: 0.1, type: "sine", gain: 0.1 },
  ],
  turnEnd: [
    { freq: E5, at: 0, len: 0.12 },
    { freq: C5, at: 0.12, len: 0.12 },
    { freq: 392, at: 0.24, len: 0.22 },
  ],
  gameOver: [
    { freq: C5, at: 0, len: 0.12, type: "triangle" },
    { freq: E5, at: 0.12, len: 0.12, type: "triangle" },
    { freq: G5, at: 0.24, len: 0.12, type: "triangle" },
    { freq: C6, at: 0.36, len: 0.2, type: "triangle" },
    { freq: G5, at: 0.6, len: 0.12, type: "triangle" },
    { freq: C6, at: 0.72, len: 0.45, type: "triangle" },
  ],
};

const MUTE_KEY = "dudl:muted";
const MASTER_GAIN = 0.6;

let context: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "true";
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, String(value));
  } catch {
    /* storage unavailable */
  }
}

/**
 * Browsers only allow audio after the user has interacted with the page, so
 * the AudioContext is created (or resumed) on the first click or key press.
 */
export function unlockAudioOnFirstGesture(): void {
  const unlock = () => {
    try {
      context ??= new AudioContext();
      if (context.state === "suspended") void context.resume();
    } catch {
      /* Web Audio unsupported */
    }
  };
  for (const type of ["pointerdown", "keydown"] as const) {
    window.addEventListener(type, unlock, { capture: true, passive: true });
  }
}

export function playSound(name: SoundName): void {
  if (import.meta.env.DEV) {
    // Lets automated tests check which sounds were triggered.
    ((window as unknown as { __sounds?: string[] }).__sounds ??= []).push(name);
  }
  if (muted || !context || context.state !== "running") return;
  const start = context.currentTime + 0.01;
  for (const note of SOUNDS[name]) scheduleNote(context, note, start);
}

function scheduleNote(ctx: AudioContext, note: Note, start: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = note.type ?? "sine";
  osc.frequency.value = note.freq;

  // Short attack and exponential release avoid audible clicks.
  const t0 = start + note.at;
  const peak = (note.gain ?? 0.15) * MASTER_GAIN;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.len);

  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + note.len + 0.02);
}
