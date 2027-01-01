// The texts of all functions stand in sdk.ts. They use only + - * / and Math.sqrt, max, min and abs, which give the same bits in every
// browser. A changed number in one of them is a new format: old scripts keep their numbers.
import { allSame, lastOf, skipMissing } from './last.ts';

type Next = (value: number) => number;

/** The rounding error of a price that does not move would lie above or below it. */
function exactWhenStill(length: number, average: (value: number) => number | null): Next {
  const isStill = allSame(length);
  return skipMissing((value) => {
    const result = average(value);
    return isStill(value) ? value : result;
  });
}

export function sma(length: number): Next {
  const sum = lastOf(
    length,
    (value) => value,
    (older, newer) => older + newer,
  );
  return exactWhenStill(length, (value) => {
    const all = sum(value);
    return all === null ? null : all / length;
  });
}

/** `weighted`: the oldest counts once, the next one twice. */
function weightedOf(length: number) {
  return lastOf(
    length,
    (value) => ({ count: 1, sum: value, weighted: value }),
    (older, newer) => ({
      count: older.count + newer.count,
      sum: older.sum + newer.sum,
      weighted: older.weighted + newer.weighted + older.count * newer.sum,
    }),
  );
}

export function wma(length: number): Next {
  const last = weightedOf(length);
  return exactWhenStill(length, (value) => {
    const all = last(value);
    return all && all.weighted / ((length * (length + 1)) / 2);
  });
}

export function regression(length: number): Next {
  const last = weightedOf(length);
  return exactWhenStill(length, (value) => {
    const all = last(value);
    return all && 3 * (all.weighted / ((length * (length + 1)) / 2)) - 2 * (all.sum / length);
  });
}

/** Written with differences, as `exponentialAverage` of the indicators, so it has the same bits. */
function smooth(length: number, factor: number): Next {
  let base = 0;
  let average = 0;
  let count = 0;
  return skipMissing((value) => {
    if (count === 0) {
      base = average = value;
    }
    average += count < length ? (value - base) / length : factor * (value - average);
    return ++count < length ? NaN : average;
  });
}

export const ema = (length: number): Next => smooth(length, 2 / (length + 1));
export const wilder = (length: number): Next => smooth(length, 1 / length);
