/**
 * What the last `length` values give together, null until there are so many. `one` is the part of a single value, `both` puts an older
 * and a newer part together. No part is ever taken out again, so the rounding error of a large value goes with it.
 */
export function lastOf<Part>(
  length: number,
  one: (value: number) => Part,
  both: (older: Part, newer: Part) => Part,
): (value: number) => Part | null {
  // Every window is the end of one block of `length` values and the start of the next.
  let block: number[] = [];
  /** Of the block before, from each place to its end. */
  let ends: Part[] = [];
  let start: Part | null = null; // of this block up to here
  let isFirst = true;
  return (value) => {
    start = start === null ? one(value) : both(start, one(value));
    const place = block.push(value) - 1;
    if (place < length - 1) {
      return isFirst ? null : both(ends[place + 1]!, start);
    }
    const whole = start;
    ends = Array<Part>(length);
    let end = (ends[place] = one(value));
    for (let i = place - 1; i > 0; i--) {
      ends[i] = end = both(one(block[i]!), end);
    }
    block = [];
    start = null;
    isFirst = false;
    return whole;
  };
}

/** Whether the last `length` values are one and the same. */
export function allSame(length: number): (value: number) => boolean {
  let last = NaN;
  let count = 0;
  return (value) => {
    count = value === last ? count + 1 : 1;
    last = value;
    return count >= length;
  };
}

/** One that is missing gives NaN, and after that it is as if it had not been there. Endless is what a division by zero gives. */
export const skipMissing =
  (next: (value: number) => number | null): ((value: number) => number) =>
  (value) =>
    Number.isFinite(value) ? (next(value) ?? NaN) : NaN;
