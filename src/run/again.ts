import { differs, largestOf } from '../nearly.ts';
import type { Lists } from './row.ts';

/** By plot, what tells whether two lists differ at a bar: numbers by more than 0.01 % of the largest one, texts and colors by a letter. */
function comparisons(one: Lists, other: Lists, count: number): ((bar: number) => boolean)[] {
  return Object.keys({ ...one, ...other }).map((name) => {
    // Colors can be in one of the two alone.
    const [a, b] = [one[name], other[name]];
    const largest = a instanceof Float64Array ? largestOf(a.subarray(0, count)) : 0;
    if (a instanceof Float64Array || b instanceof Float64Array) {
      return (bar) => differs((a?.[bar] ?? NaN) as number, (b?.[bar] ?? NaN) as number, largest);
    }
    return (bar) => (a?.[bar] ?? null) !== (b?.[bar] ?? null);
  });
}

/**
 * The first of the first `same` bars that has another value than before, -1 for none. There the bars of both runs are the same, so a
 * script that knows nothing of the run before gives the same values.
 */
export function firstChange(before: Lists, now: Lists, same: number): number {
  let first = same;
  for (const isOther of comparisons(now, before, same)) {
    for (let i = 0; i < first; i++) {
      if (isOther(i)) {
        first = i;
      }
    }
  }
  return first < same ? first : -1;
}

/** The last bar from `from` on with another value in `part` than in `full`, `from - 1` for none. */
export function lastChange(full: Lists, part: Lists, from: number): number {
  const count = Object.values(full)[0]?.length ?? 0;
  let last = from - 1;
  for (const isOther of comparisons(full, part, count)) {
    for (let i = count - 1; i > last; i--) {
      if (isOther(i)) {
        last = i;
      }
    }
  }
  return last;
}
