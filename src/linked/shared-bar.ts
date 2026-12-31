import { intervalMs, isCalendarInterval } from '../interval.ts';
import { countFirst } from '../time/count.ts';
import { endOf, startOf } from '../time/periods.ts';
import { dayAt, type Sessions } from '../time/sessions.ts';
import type { Interval } from '../types.ts';

/** Bars of one market. `timezone` is that of its exchange. */
export interface Market {
  readonly interval: Interval;
  readonly timezone: string;
  /** Null: nobody has told its hours. */
  readonly sessions: Sessions | null;
}

const DAY = 86_400_000;

/** From when to when a bar goes. `byDate`: its trading day, written as if it were UTC. */
function spanOf(
  time: number,
  { interval, timezone, sessions }: Market,
  byDate: boolean,
): readonly [start: number, end: number] {
  if (isCalendarInterval(interval)) {
    return [startOf(time, interval), endOf(time, interval)];
  }
  const length = intervalMs(interval);
  if (!byDate) {
    return [time, time + length];
  }
  const session = sessions?.next(time);
  const today = dayAt(time, timezone);
  // Also one that opens in the middle of the bar. Outside of them the clock counts, but no day comes before an earlier one: a
  // session after midnight is still of the day before.
  const isIn = session && session.start < time + length;
  const day = isIn ? session.day : Math.min(today, session?.day ?? today);
  return [day, day + Math.max(DAY, length)];
}

/**
 * The first of these bars that shares time with a bar of another chart, or null: then there is nothing to point at. As soon as one of the
 * two is a day or longer, a shared trading day counts: without the hours of the symbol that is the date on the clock.
 */
export function sharedBar(
  bars: readonly { readonly time: number }[],
  own: Market,
  time: number,
  other: Market,
): number | null {
  const byDate = isCalendarInterval(own.interval) || isCalendarInterval(other.interval);
  const [start, end] = spanOf(time, other, byDate);
  const index = countFirst(bars.length, (i) => spanOf(bars[i]!.time, own, byDate)[1] <= start);
  return index < bars.length && spanOf(bars[index]!.time, own, byDate)[0] < end ? index : null;
}
