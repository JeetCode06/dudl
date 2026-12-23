/**
 * Displays the time left in a phase. Purely cosmetic: the server's timer
 * decides when a phase ends. The deadline is computed from the remaining time
 * the server reported, so differences between client and server clocks do not
 * matter.
 */
export class Countdown {
  private deadline = 0;
  private duration = 1;
  private interval: ReturnType<typeof setInterval> | null = null;
  private lastSecond = -1;
  /** Called each time the displayed number of seconds changes. */
  onSecond: ((secondsLeft: number) => void) | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly label: HTMLElement,
    private readonly bar: HTMLElement,
  ) {}

  start(remainingMs: number, durationMs: number): void {
    this.deadline = performance.now() + remainingMs;
    this.duration = Math.max(1, durationMs);
    this.container.hidden = false;
    this.update();
    this.interval ??= setInterval(() => this.update(), 250);
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    this.container.hidden = true;
    this.lastSecond = -1;
    this.label.textContent = "";
    this.bar.style.transform = "scaleX(0)";
  }

  private update(): void {
    const left = Math.max(0, this.deadline - performance.now());
    const seconds = Math.ceil(left / 1000);
    this.label.textContent = String(seconds);
    if (seconds !== this.lastSecond) {
      this.lastSecond = seconds;
      this.onSecond?.(seconds);
    }
    this.bar.style.transform = `scaleX(${left / this.duration})`;
    this.container.dataset.urgent = String(left <= 10_000);
  }
}
