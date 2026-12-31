import { isCalendarInterval } from '../interval.ts';
import { fromZoned } from '../scale/time-zone.ts';
import { endOf } from '../time/periods.ts';
import { dayAt } from '../time/sessions.ts';
import type { ChartData } from './model.ts';

const DAY = 86_400_000;
/** How far from now the list of what is coming goes. */
export const AHEAD = 30 * DAY;

/** Unix milliseconds. `from` counts and `to` does not. */
export interface Range {
  readonly from: number;
  readonly to: number;
}

/** Whether each of `others` is inside of one of `ranges`. */
export const cover = (ranges: readonly Range[], others: readonly Range[]) =>
  others.every((other) => ranges.some(({ from, to }) => from <= other.from && other.to <= to));

/**
 * The dates that the bars from `from` to `to` need, and those to ask for: a screen more on both sides, in whole days at the exchange with one to
 * spare, because an evening can belong to the next day. The list always has what comes after the last bar too. For who looks far back that is a
 * range of its own, so nobody is asked for the years between. `now`: on a weekend it is days after the last bar. When it is longer ago than the
 * list goes ahead, as for a symbol that is gone, no bar waits any more, and only what comes from now on counts.
 */
export function rangesOf(
  { bars, symbol: { timezone }, interval }: Pick<ChartData, 'bars' | 'symbol' | 'interval'>,
  from: number,
  to: number,
  now: number,
): { needed: readonly Range[]; asked: readonly Range[] } {
  const last = bars.length - 1;
  const instant = (time: number) => (isCalendarInterval(interval) ? fromZoned(time, timezone) : time);
  const end = instant(endOf(bars[last]!.time, interval));
  const isOld = now - end > AHEAD;
  const next = isOld ? now : end;
  const horizon = Math.max(end, now) + AHEAD;
  /** The first one after a bar. */
  const after = (index: number) => (index < last ? instant(bars[index + 1]!.time) : isOld ? end : horizon);
  // What came since the bar before the first one stands at the first one.
  const before = (index: number) => instant(bars[Math.max(0, index - 1)]!.time);
  const screen = to - from + 1;
  const day = (time: number, more: number) => fromZoned(dayAt(time, timezone) + more * DAY, timezone);
  const seen = { from: day(before(from - screen), -1), to: day(after(Math.min(last, to + screen)), 2) };
  const coming = { from: day(next, -1), to: day(horizon, 2) };
  return {
    needed: [
      { from: before(from), to: after(to) },
      { from: next, to: horizon },
    ],
    asked: seen.to < coming.from ? [seen, coming] : [{ from: seen.from, to: coming.to }],
  };
}
