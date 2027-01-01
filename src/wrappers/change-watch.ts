const LIMIT = 5;
const WINDOW = 10_000;

/** Notices an option that is a new object every time, and warns about it once. */
export class ChangeWatch {
  private readonly now: () => number;
  private readonly warn: () => void;
  private times: readonly number[] = []; // of the last changes
  private warned = false;

  /** `now` in milliseconds. `effect` says what a change of this option leads to. */
  constructor(option: string, effect: string, now: () => number, warn: (message: string) => void) {
    this.now = now;
    this.warn = () =>
      warn(
        `candlespan: "${option}" has changed ${LIMIT} times within ${WINDOW / 1000} seconds, and it is compared by identity. ${effect}`,
      );
  }

  /** To be called for every change. Returns whether there were too many. */
  changed(): boolean {
    const now = this.now();
    this.times = [...this.times, now].slice(-LIMIT);
    const often = this.times.length === LIMIT && now - this.times[0]! < WINDOW;
    if (often && !this.warned) {
      this.warn();
    }
    this.warned ||= often;
    return often;
  }
}
