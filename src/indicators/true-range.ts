import type { Bar } from '../types.ts';
import { Memory } from './memory.ts';
import { wilder } from './running.ts';

/** Wilder's true range: how far the price went since the close before. The first bar has only its own range. */
export const trueRange = (bars: readonly Bar[]): number[] =>
  bars.map(({ high, low }, i) => {
    const before = bars[i - 1]?.close ?? low;
    return Math.max(high, before) - Math.min(low, before);
  });

/** Wilder's smoothing: the mean of the first `length` values, and then each new one counts 1 / `length`. */
export const wilderAverage = (values: readonly number[], length: number): number[] =>
  wilder(new Memory(), values, length);
