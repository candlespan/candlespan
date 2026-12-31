import type { Bar } from '../../types.ts';
import { volumeOf } from './profile.ts';

export interface Vwap {
  /** By bar, from the first one of `bars` on. NaN before anything was traded, and from the first bar on whose volume is missing. */
  readonly values: Float64Array;
  /** The place of that bar, or null. */
  readonly brokenAt: number | null;
}

/** The average price of all that was traded from bar `from` on, with the middle of high, low and close for each bar. */
export function vwapFrom(bars: readonly Bar[], from: number): Vwap {
  const values = new Float64Array(bars.length).fill(NaN);
  let [sum, weight] = [0, 0];
  for (let i = from; i < bars.length; i++) {
    const { high, low, close } = bars[i]!;
    const volume = volumeOf(bars[i]!);
    if (volume === undefined) {
      return { values, brokenAt: i };
    }
    sum += ((high + low + close) / 3) * volume;
    weight += volume;
    if (weight) {
      values[i] = sum / weight;
    }
  }
  return { values, brokenAt: null };
}
