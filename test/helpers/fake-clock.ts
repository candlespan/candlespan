import type { Clock } from '../../src/clock.ts';

/** Time that passes only in `advance`. */
export class FakeClock implements Clock {
  private time = 0;
  private timers: { readonly at: number; readonly run: () => void }[] = [];

  /** How many timers are open. */
  get waiting(): number {
    return this.timers.length;
  }

  now(): number {
    return this.time;
  }

  after(milliseconds: number, run: () => void): () => void {
    const timer = { at: this.time + milliseconds, run };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((each) => each !== timer);
    };
  }

  /** Runs the timers in the order of their time, also those that are set on the way. */
  advance(milliseconds: number): void {
    const end = this.time + milliseconds;
    for (;;) {
      // The sort is stable: of two at the same time the one that was set first.
      const next = this.timers.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) {
        break;
      }
      this.timers = this.timers.filter((each) => each !== next);
      this.time = next.at;
      next.run();
    }
    // One that runs can advance it further by itself. No clock of a desk ever goes back.
    this.time = Math.max(this.time, end);
  }
}
