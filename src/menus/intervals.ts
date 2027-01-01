import { intervalMs, isInterval, parseInterval } from '../interval.ts';
import { isObject } from '../tell-page.ts';
import type { Interval } from '../types.ts';

/** What a trader can set in the menu of the intervals. */
export interface IntervalSettings {
  /** With keys, so that the stars of two tabs are put together. */
  favorites: readonly { readonly key: Interval }[];
}

/** Each one once, the shortest first. What is no interval is left out: a datafeed that has one must not end the menu. */
export const byLength = (intervals: readonly unknown[]): Interval[] =>
  [...new Set(intervals)].filter(isInterval).sort((one, other) => intervalMs(one) - intervalMs(other));

/** An option of the page. Throws for a wrong one, because a typo that does nothing is hard to find. */
export function checkIntervals(name: string, intervals: readonly Interval[]): readonly Interval[] {
  if (!Array.isArray(intervals)) {
    throw new TypeError(`intervalMenu: "${name}" must be a list of intervals`);
  }
  const wrong = intervals.findIndex((each) => !isInterval(each));
  if (wrong >= 0) {
    throw new RangeError(
      `intervalMenu: "${name}" has "${String(intervals[wrong])}", which is no interval such as "1h" or "1D"`,
    );
  }
  return byLength(intervals);
}

/** The reason for each interval that this customer does not have. Throws for a wrong one: it would lock nothing, and nobody would see it. */
export function checkDenied(denied: { readonly [Each in Interval]?: string | undefined }): ReadonlyMap<string, string> {
  if (!isObject(denied)) {
    throw new TypeError('intervalMenu: "denied" must be an object with a reason for each interval');
  }
  const reasons = Object.entries(denied).filter((each): each is [Interval, string] => each[1] !== undefined);
  checkIntervals(
    'denied',
    reasons.map(([key]) => key),
  );
  for (const [key, reason] of reasons) {
    if (typeof reason !== 'string' || !reason) {
      throw new TypeError(`intervalMenu: "denied" needs a reason for "${key}"`);
    }
  }
  return new Map(reasons);
}

/** Without the entries that a newer version may have stored. */
export function readFavorites(value: unknown): IntervalSettings['favorites'] {
  if (!Array.isArray(value)) {
    throw new TypeError('needs a list such as [{ key: "1h" }]');
  }
  return value.filter((entry: unknown) => isObject(entry) && isInterval((entry as { key?: unknown }).key));
}

const UNITS = { s: 'second', m: 'minute', h: 'hour', D: 'day', W: 'week', M: 'month' } as const;

/** '1 hour', in the language of the `locale`. For the ear, where 1m and 1M are the same. */
export function inWords(interval: Interval, locale = 'en'): string {
  const { count, unit } = parseInterval(interval);
  return new Intl.NumberFormat(locale, { style: 'unit', unit: UNITS[unit], unitDisplay: 'long' }).format(count);
}
