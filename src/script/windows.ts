import { lastOf, skipMissing } from './last.ts';

type Next = (value: number) => number;

const same = (value: number) => value;

export const sum = (length: number): Next => skipMissing(lastOf(length, same, (older, newer) => older + newer));
export const highest = (length: number): Next =>
  skipMissing(lastOf(length, same, (older, newer) => Math.max(older, newer)));
export const lowest = (length: number): Next =>
  skipMissing(lastOf(length, same, (older, newer) => Math.min(older, newer)));

export function deviation(length: number): Next {
  const last = lastOf(
    length,
    (value) => ({ count: 1, mean: value, squares: 0 }),
    (older, newer) => {
      const count = older.count + newer.count;
      const apart = newer.mean - older.mean;
      return {
        count,
        mean: older.mean + apart * (newer.count / count),
        squares: older.squares + newer.squares + apart * apart * ((older.count * newer.count) / count),
      };
    },
  );
  return skipMissing((value) => {
    const all = last(value);
    return all && Math.sqrt(all.squares / length);
  });
}

export function change(length = 1): Next {
  const values: number[] = [];
  let count = 0;
  return skipMissing((value) => {
    const place = count++ % length;
    const before = values[place] ?? NaN;
    values[place] = value;
    return value - before;
  });
}

export function total(): Next {
  let all = 0;
  return skipMissing((value) => (all += value));
}

/** `sign`: 1 for a high, -1 for a low. Here a missing value counts as a bar, because `back` of a plot counts bars. */
const swing =
  (sign: 1 | -1) =>
  (left: number, right: number): Next => {
    const size = left + right + 1;
    const values: number[] = [];
    let count = 0;
    /** NaN before the first one and for a missing one. */
    const ago = (bars: number) => sign * (values[(count - 1 - bars) % size] ?? NaN);
    return (value) => {
      values[count++ % size] = Number.isFinite(value) ? value : NaN;
      if (count < size) {
        return NaN;
      }
      const middle = ago(right);
      for (let i = 0; i < right; i++) {
        if (!(ago(i) < middle)) {
          return NaN;
        }
      }
      for (let i = right + 1; i < size; i++) {
        if (!(ago(i) <= middle)) {
          return NaN;
        }
      }
      return sign * middle;
    };
  };
export const swingHigh = swing(1);
export const swingLow = swing(-1);
