import { intervalMs, isCalendarInterval } from '../interval.ts';
import { toZoned } from '../scale/time-zone.ts';
import { countFirst } from '../time/count.ts';
import { endOf, startOf } from '../time/periods.ts';
import type { Interval } from '../types.ts';

/** Bars of one market. `timezone` is that of its exchange. */
export interface Market {
  readonly interval: Interval;
  readonly timezone: string;
}

/** From when to when a bar goes. `byDate`: in dates of its exchange, written as if they were UTC. */
function spanOf(time: number, { interval, timezone }: Market, byDate: boolean): readonly [start: number, end: number] {
  if (isCalendarInterval(interval)) return [startOf(time, interval), endOf(time, interval)];
  const start = byDate ? toZoned(time, timezone) : time;
  return [start, start + intervalMs(interval)];
}

/**
 * The first of these bars that shares time with a bar of another chart, or null: then there is nothing to point at. As soon as one of the
 * two is a day or longer, a shared date counts.
 * shortcut: an evening that belongs to the next trading day counts as the day on the clock, use the trading hours once symbols of futures have them.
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
