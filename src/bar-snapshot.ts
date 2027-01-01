import type { Bar } from './types.ts';

const highs = new WeakMap<readonly Bar[], { from: number; high: number }>();

/** Of all bars. It reads only the last bar that it has seen and those after it, also in the next copy of a snapshot. */
export function highestOf(bars: readonly Bar[]): number {
  let { from, high } = highs.get(bars) ?? { from: 0, high: -Infinity };
  for (; from < bars.length; from++) {
    high = Math.max(high, bars[from]!.high);
  }
  highs.set(bars, { from: Math.max(0, bars.length - 1), high });
  return high;
}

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
      const seen = highs.get(this.copy);
      this.copy = Object.freeze(bars.slice());
      if (seen && this.changedFrom && seen.from <= this.changedFrom) {
        highs.set(this.copy, seen);
      }
    }
    return this.copy;
  }
}
