// The parts of a formula that need some of the values before. Each remembers its own ones.
import type { Bar } from '../types.ts';
import { simpleAverage } from './averages.ts';
import type { Memory } from './memory.ts';
import { movesOf, ratesOf } from './parts.ts';
import { trueRange } from './true-range.ts';
import { averageKnown } from './windows.ts';

/** What `calculate` gives for each value, where so many `before` it decide it and none that is older. `block`: see `Reach`. */
export function windowed<Value, Result>(
  memory: Memory,
  values: readonly Value[],
  before: number,
  calculate: (values: readonly Value[]) => Result[],
  block?: number,
): Result[] {
  const { all, skip } = memory.window(values, before, block);
  return calculate(all).slice(skip);
}

export const mean = (memory: Memory, values: readonly number[], length: number) =>
  windowed(memory, values, length - 1, (all) => simpleAverage(all, length), length);
/** The mean of the values that are known. Each of the others is a gap. */
export const meanKnown = (memory: Memory, values: readonly number[], length: number) =>
  averageKnown(values, (known) => mean(memory, known, length));

export const moves = (memory: Memory, values: readonly number[], back = 1) =>
  windowed(memory, values, back, (all) => movesOf(all, back));
export const rates = (memory: Memory, values: readonly number[], back = 1) =>
  windowed(memory, values, back, (all) => ratesOf(all, back));
export const ranges = (memory: Memory, bars: readonly Bar[]) => windowed(memory, bars, 1, trueRange);

/** An average of values that begin only at `first`. */
export function beginningAt(
  memory: Memory,
  first: number,
  values: readonly number[],
  average: (values: readonly number[]) => number[],
): number[] {
  const own = memory.keep({ left: first });
  const skip = Math.min(own.left, values.length);
  own.left -= skip;
  return values
    .slice(0, skip)
    .map(() => NaN)
    .concat(average(values.slice(skip)));
}
