import { intervalMs, parseInterval } from '../interval.ts';
import type { Bar, Interval } from '../types.ts';
import { countFirst } from './count.ts';
import { endOf, isOpen, startOf } from './periods.ts';

export interface Source {
  /** Of the other bar. */
  readonly index: number;
  /** The period of that bar had ended when the bar of the chart began. So the price is from before it, and has to be named with its date. */
  readonly past: boolean;
  /** The period of that bar begins only after the one of the bar of the chart, as in a time zone where it is tomorrow already. */
  readonly later: boolean;
  /** `past`, and it is the last one: the line has ended. */
  readonly ended: boolean;
}

export interface Match {
  /** Whether the last bar of the chart is still open, at the moment of the call of `matchBars`. */
  readonly open: boolean;
  /** Null where no other bar had opened yet. */
  at(index: number): Source | null;
}

/**
 * Which bar of another market belongs to a bar of the chart: the last one that opened no later. Days, weeks and months are
 * matched by date. While the last bar of the chart is open it is the newest one. `timezone` is that of the main symbol. The
 * clock is read once, so all answers are of one moment.
 */
export function matchBars(
  bars: readonly Bar[],
  other: readonly Bar[],
  { interval, timezone }: { readonly interval: Interval; readonly timezone: string },
  now = Date.now(),
): Match {
  const newest = other.length - 1;
  const last = bars.at(-1);
  const open = last !== undefined && isOpen(last, interval, timezone, now);
  const { count, unit } = parseInterval(interval);
  // Only the exchange knows over which weekend or holiday it has counted two days, so such a bar ends when the next one begins.
  const untilNext = unit === 'D' && count > 1;
  // Asked for each visible bar in a frame, and only these two have a start that is not their time.
  const begins = unit === 'W' || unit === 'M' ? (bar: Bar) => startOf(bar.time, interval) : (bar: Bar) => bar.time;
  // The interval is a text, and reading it for each of thousands of bars takes longer than all the rest.
  const length = intervalMs(interval);
  const ends = unit === 'M' ? (bar: Bar) => endOf(bar.time, interval) : (bar: Bar) => begins(bar) + length;
  const end = newest < 0 ? 0 : ends(other[newest]!);
  let near = -1; // the last answer
  return {
    open,
    at(index) {
      const bar = bars[index];
      if (!bar || newest < 0) {
        return null;
      }
      const start = begins(bar);
      if (start >= end) {
        return { index: newest, past: true, later: false, ended: true };
      }
      if (open && bar === last) {
        return { index: newest, past: false, later: begins(other[newest]!) >= ends(bar), ended: false };
      }
      // A frame asks for one bar after the other, so most often it is the one of before or the next one.
      const isNear = near >= 0 && begins(other[near]!) <= start;
      const first = isNear ? near + 1 : 0;
      const later = isNear && near + 2 < other.length && begins(other[near + 2]!) > start ? near + 2 : other.length;
      const found = first + countFirst(later - first, (at) => begins(other[first + at]!) <= start) - 1;
      near = found;
      if (found < 0) {
        return null;
      }
      return {
        index: found,
        past: !(untilNext && found < newest) && ends(other[found]!) <= start,
        later: false,
        ended: false,
      };
    },
  };
}
