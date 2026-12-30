import type { Bar } from './types.ts';

/**
 * The bars as layers and candles get them: a list in which nobody can change a price. The bars in it are frozen by the
 * loader when they come, because going through 100,000 of them takes milliseconds of every tick.
 */
export class BarSnapshot {
  /** All bars before this index are the same objects as in the copy before this one. */
  changedFrom = 0;
  private source: readonly Bar[] | null = null;
  private copy: readonly Bar[] = [];
  private from = Infinity; // the first bar that the list has changed since the copy

  /** The list has been changed in place, from this bar on. Another list needs no call. */
  invalidate(from = 0): void {
    this.from = Math.min(this.from, from);
  }

  read(bars: readonly Bar[]): readonly Bar[] {
    const isOther = bars !== this.source;
    if (isOther || this.from < Infinity) {
      this.changedFrom = isOther ? 0 : this.from;
      this.from = Infinity;
      this.source = bars;
      this.copy = Object.freeze(bars.slice());
    }
    return this.copy;
  }
}
