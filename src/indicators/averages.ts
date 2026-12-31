// Every function returns one result per value, NaN where there is none.
import { Memory } from './memory.ts';
import { exponential, strength } from './running.ts';
import { averageFrom } from './windows.ts';

/** The mean of the last `length` values. */
export function simpleAverage(values: readonly number[], length: number): number[] {
  const result = Array<number>(values.length).fill(NaN);
  // Every window is the end of one block of `length` values and the start of the next. So each value is added twice and
  // never subtracted: a running sum that subtracts keeps the rounding error of a large value that has long left it.
  const ends = Array<number>(length + 1).fill(0); // sums of the block before, from each place to its end
  let start = 0; // sum of this block up to here
  for (let i = 0; i < values.length; i++) {
    const place = i % length;
    start = (place ? start : 0) + values[i]!;
    if (i >= length - 1) {
      result[i] = (ends[place + 1]! + start) / length;
    }
    if (place === length - 1) {
      for (let back = 0; back < length; back++) {
        ends[place - back] = ends[length - back]! + values[i - back]!;
      }
    }
  }
  return result;
}

/** Starts with the mean of `length` values from `from` on. Equal values give exactly that value. */
export const exponentialAverage = (values: readonly number[], length: number, from = 0): number[] =>
  averageFrom(from, values, (later) => exponential(new Memory(), later, length));

/**
 * Wilder's relative strength index, 0 to 100. With `complete` false there are older values that nobody has loaded, and a result that
 * still depends on them is NaN.
 */
export const relativeStrength = (values: readonly number[], length: number, complete: boolean): number[] =>
  strength(new Memory(), values, length, complete);
