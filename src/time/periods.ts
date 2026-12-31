import { intervalMs, isCalendarInterval, parseInterval } from '../interval.ts';
import { fromZoned, toZoned } from '../scale/time-zone.ts';
import type { Bar, Interval } from '../types.ts';
import { countFirst } from './count.ts';

const DAY = 86_400_000;

/**
 * When the period of a bar begins. A week begins on Monday, also when it is stamped with another day of it, and one that is
 * stamped Saturday or Sunday is the week after. `fromSunday`, see `weekFromSunday`: it begins on Sunday, and a Saturday is its last day.
 * A month begins on its first day. Every other bar begins at its time.
 */
export function startOf(time: number, interval: Interval, fromSunday = false): number {
  const { unit } = parseInterval(interval);
  // Day 0 was a Thursday. Its Monday is day -3, and the Saturday that counts for that week already is day -5.
  if (unit === 'W' && fromSunday) {
    return (Math.floor((time / DAY + 4) / 7) * 7 - 4) * DAY;
  }
  if (unit === 'W') {
    return (Math.floor((time / DAY + 5) / 7) * 7 - 3) * DAY;
  }
  if (unit === 'M') {
    return monthOf(time, 0);
  }
  return time;
}

/** When it ends, exclusive. For D, W and M that is midnight in UTC, which stands for midnight at the exchange, like the times of these bars. */
export function endOf(time: number, interval: Interval, fromSunday = false): number {
  const { count, unit } = parseInterval(interval);
  return unit === 'M' ? monthOf(time, count) : startOf(time, interval, fromSunday) + intervalMs(interval);
}

/** Whether it still runs at the moment `now`. Never for a bar that says it is closed. */
export function isOpen(
  bar: { readonly time: number; readonly closed?: boolean | undefined },
  interval: Interval,
  timezone: string,
  now: number,
): boolean {
  return !bar.closed && (isCalendarInterval(interval) ? toZoned(now, timezone) : now) < endOf(bar.time, interval);
}

/** 'YYYY-MM-DD', a real day from 1900 on. */
export function isDay(text: unknown): text is string {
  // A day that its month does not have gives null or another day. On the way to 2026 a date field reports the year 0002.
  return typeof text === 'string' && text >= '1900' && new Date(text).toJSON()?.slice(0, 10) === text;
}

/** Whether the bar at this place is over at that time. */
export function hasEnded(
  bars: readonly Pick<Bar, 'time'>[],
  at: number,
  time: number,
  interval: Interval,
  fromSunday = false,
): boolean {
  const { count, unit } = parseInterval(interval);
  const end = () => endOf(bars[at]!.time, interval, fromSunday);
  // Only the exchange knows over which weekend or holiday it has counted two days, so such a bar ends when the next one begins.
  if (unit === 'D' && count > 1) {
    return (bars[at + 1]?.time ?? end()) <= time;
  }
  // The last bar of a session can be shorter than its interval, as the one at 20:00 of 5h that ends at midnight.
  return end() <= time || (!isCalendarInterval(interval) && (bars[at + 1]?.time ?? Infinity) <= time);
}

/** The last bar that had ended when this day began at the exchange, -1 if none had. */
export function lastBefore(
  bars: readonly Pick<Bar, 'time'>[],
  day: string,
  interval: Interval,
  timezone: string,
  fromSunday = false,
): number {
  const midnight = Date.parse(day);
  const start = isCalendarInterval(interval) ? midnight : fromZoned(midnight, timezone);
  return countFirst(bars.length, (at) => hasEnded(bars, at, start, interval, fromSunday)) - 1;
}

/** The first day of the month that comes `later` months after the one of `time`. */
function monthOf(time: number, later: number): number {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + later);
}
