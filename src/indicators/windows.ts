// What a window of the last `length` values gives. One result per value, NaN where the window is not full.
import type { Bar } from '../types.ts';

type Values = readonly number[];

/** The place of the extreme, of equal ones the newest. */
function placesOf(values: Values, length: number, isBeyond: (value: number, other: number) => boolean): number[] {
  const result = Array<number>(values.length).fill(NaN);
  let at = -1;
  for (let i = 0; i < values.length; i++) {
    const first = i - length + 1;
    // Only once it has left the window all of it is looked at again.
    if (at < first) {
      at = Math.max(first, 0);
      for (let each = at + 1; each <= i; each++) {
        if (!isBeyond(values[at]!, values[each]!)) {
          at = each;
        }
      }
    } else if (!isBeyond(values[at]!, values[i]!)) {
      at = i;
    }
    if (first >= 0) {
      result[i] = at;
    }
  }
  return result;
}

export const placesOfHighest = (values: Values, length: number) =>
  placesOf(values, length, (value, other) => value > other);
export const placesOfLowest = (values: Values, length: number) =>
  placesOf(values, length, (value, other) => value < other);

export const highest = (values: Values, length: number) =>
  placesOfHighest(values, length).map((at) => values[at] ?? NaN);
export const lowest = (values: Values, length: number) => placesOfLowest(values, length).map((at) => values[at] ?? NaN);

/** The middle between the highest and the lowest price of the last bars. */
export function middleOf(bars: readonly Bar[], length: number): number[] {
  const bottom = lowest(
    bars.map((bar) => bar.low),
    length,
  );
  return highest(
    bars.map((bar) => bar.high),
    length,
  ).map((top, i) => (top + bottom[i]!) / 2);
}

/** The standard deviation of the whole window, and not an estimate for more than it: divided by `length`. `means` are its averages. */
export function deviation(values: Values, length: number, means: Values): number[] {
  return means.map((mean, i) => {
    if (Number.isNaN(mean)) {
      return NaN;
    }
    let sum = 0;
    for (let each = i - length + 1; each <= i; each++) {
      sum += (values[each]! - mean) ** 2;
    }
    return Math.sqrt(sum / length);
  });
}

/** The newest value counts `length` times, the one before once less, the oldest one once. */
export function weightedAverage(values: Values, length: number): number[] {
  const weights = (length * (length + 1)) / 2;
  return values.map((_, i) => {
    if (i < length - 1) {
      return NaN;
    }
    let sum = 0;
    for (let weight = 1; weight <= length; weight++) {
      sum += weight * values[i - length + weight]!;
    }
    return sum / weights;
  });
}

/** An average of values that begin only at `first`. */
export const averageFrom = (first: number, values: Values, average: (values: Values) => number[]): number[] => [
  ...values.slice(0, first).map(() => NaN),
  ...average(values.slice(first)),
];

/** An average of the values that are known. Each of the others is a gap, and the average goes on behind it. */
export function averageKnown(values: Values, average: (values: Values) => number[]): number[] {
  const averages = average(values.filter((value) => !Number.isNaN(value)));
  let next = 0;
  return values.map((value) => (Number.isNaN(value) ? NaN : averages[next++]!));
}
