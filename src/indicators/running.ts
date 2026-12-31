// Averages that go on from their last value. Each value is a step, and what the next one needs is kept.
import type { Memory } from './memory.ts';

/**
 * Starts with the mean of the first `length` values. Written with differences, so that equal values give exactly that
 * value: MACD would draw the rounding error of a price that does not move as columns.
 */
export function exponential(memory: Memory, values: readonly number[], length: number): number[] {
  const own = memory.keep({ count: 0, base: 0, average: 0 });
  const factor = 2 / (length + 1);
  return values.map((value) => {
    if (!own.count) {
      own.base = own.average = value;
    }
    own.average += own.count < length ? (value - own.base) / length : factor * (value - own.average);
    return ++own.count < length ? NaN : own.average;
  });
}

/** Wilder's smoothing: the mean of the first `length` values, and then each new one counts 1 / `length`. */
export function wilder(memory: Memory, values: readonly number[], length: number): number[] {
  const own = memory.keep({ count: 0, average: 0 });
  return values.map((value) => {
    own.average += own.count < length ? value / length : (value - own.average) / length;
    return ++own.count < length ? NaN : own.average;
  });
}

/** How much of the average move may come from before the first value: a tenth of a point of the result. */
const UNKNOWN_SHARE = 0.001;
/** There may have been a jump by this share of the price just before the first value, however quiet it is since. */
const UNKNOWN_JUMP = 0.07;

/**
 * Wilder's relative strength index, 0 to 100. With `complete` false there are older values that nobody has loaded, and
 * a result that still depends on them is NaN. Counting bars is not enough for that: while the price stands still, the
 * old moves never lose their weight against newer ones.
 */
export function strength(memory: Memory, values: readonly number[], length: number, complete: boolean): number[] {
  // `largest` is an idea of how large the unknown moves were, on average like `gain` and `loss`, and `unknown` their weight.
  // `still` counts the bars since the last move.
  const own = memory.keep({ count: 0, before: NaN, gain: 0, loss: 0, largest: 0, unknown: 1, still: 0 });
  return values.map((value) => {
    const place = own.count++;
    const change = value - own.before;
    own.before = value;
    if (!place) {
      own.largest = (Math.abs(value) * UNKNOWN_JUMP) / length;
      return NaN;
    }
    const [up, down] = [Math.max(change, 0) / length, Math.max(-change, 0) / length];
    if (place <= length) {
      own.gain += up;
      own.loss += down;
      if (place < length) {
        return NaN;
      }
      own.largest = Math.max(own.gain + own.loss, own.largest);
    } else {
      own.still++;
      // Without a move everything shrinks alike, and the result stays. Shrinking it anyway would end at 0 after some
      // hours, and the result would wander to 50. Only with a length of 1 nothing at all is left.
      if (up || down || length === 1) {
        const kept = (1 - 1 / length) ** own.still;
        own.gain = own.gain * kept + up;
        own.loss = own.loss * kept + down;
        own.unknown *= kept;
        own.still = 0;
        own.largest = Math.max(own.largest, own.gain + own.loss);
      }
    }
    const { gain, loss } = own;
    const known = complete || own.unknown * (own.largest || 1) <= UNKNOWN_SHARE * (gain + loss);
    return known ? (gain + loss ? 100 * (gain / (gain + loss)) : 50) : NaN;
  });
}
