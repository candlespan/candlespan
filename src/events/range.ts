import { isCalendarInterval } from '../interval.ts';
import { fromZoned } from '../scale/time-zone.ts';
import { endOf } from '../time/periods.ts';
import { dayAt } from '../time/sessions.ts';
import type { ChartData } from './model.ts';

const DAY = 86_400_000;
/** How far after the last bar the list of what is coming goes. */
export const AHEAD = 30 * DAY;

/** Unix milliseconds. `from` counts and `to` does not. */
export interface Range {
  readonly from: number;
  readonly to: number;
}

export const covers = (range: Range, other: Range) => range.from <= other.from && other.to <= range.to;

/**
 * The dates that the bars from `from` to `to` need, and those to ask for: a screen more on both sides, in whole days at the exchange with one to
 * spare, because an evening can belong to the next day.
 */
export function rangesOf(
  { bars, symbol: { timezone }, interval }: Pick<ChartData, 'bars' | 'symbol' | 'interval'>,
  from: number,
  to: number,
): { needed: Range; asked: Range } {
  const last = bars.length - 1;
  const instant = (time: number) => (isCalendarInterval(interval) ? fromZoned(time, timezone) : time);
  /** The first one after a bar. */
  const after = (index: number) =>
    index < last ? instant(bars[index + 1]!.time) : instant(endOf(bars[last]!.time, interval)) + AHEAD;
  // What came since the bar before the first one stands at the first one.
  const before = (index: number) => instant(bars[Math.max(0, index - 1)]!.time);
  const screen = to - from + 1;
  const day = (time: number, more: number) => fromZoned(dayAt(time, timezone) + more * DAY, timezone);
  return {
    needed: { from: before(from), to: after(to) },
    asked: { from: day(before(from - screen), -1), to: day(after(Math.min(last, to + screen)), 2) },
  };
}
