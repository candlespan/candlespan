import { intervalMs, isCalendarInterval } from '../interval.ts';
import { fromZoned } from '../scale/time-zone.ts';
import { periodOf, type LastBar } from '../time/adjusted.ts';
import { countFirst } from '../time/count.ts';
import { weekFromSunday } from '../time/hours.ts';
import { startOf } from '../time/periods.ts';
import { onLevel } from './crossing.ts';
import type { ChartData } from './seat.ts';
import type { PriceRule } from './types.ts';

/** The place of the first bar that begins after the one of `then` has ended. */
function firstAfter(then: LastBar, { bars, interval, symbol: { timezone, hours } }: ChartData): number {
  const fromSunday = weekFromSunday(hours);
  const { end } = periodOf(then.time, then.interval, timezone, fromSunday);
  if (isCalendarInterval(interval)) {
    return countFirst(bars.length, (at) => startOf(bars[at]!.time, interval, fromSunday) < end);
  }
  // As a moment: the clock of the exchange goes back once a year, and shows an hour twice.
  const moment = isCalendarInterval(then.interval) ? fromZoned(end, timezone) : then.time + intervalMs(then.interval);
  return countFirst(bars.length, (at) => bars[at]!.time < moment);
}

/**
 * Whether the bars show that a price was reached since the bar of `then`, which nobody saw: after a sleep, a reload, or while the chart had
 * another symbol. Nothing fires for it. Not the bar of then, which can have been there before, and not the last one, which is still
 * being watched. `known`: so many bars were there when it was last asked and said no.
 *
 * A bar does not say whether its high or its low came first. But its open is before both, and its close after both: whatever opens
 * below the price and has a high at it or above has crossed it upwards, and so has one with a low below it that closes at it or above.
 * Downwards it is the same, the other way round.
 */
export function wasMissed({ price, when }: PriceRule, then: LastBar, data: ChartData, known = 0): boolean {
  const { bars, symbol } = data;
  const seen = (value: number) => onLevel(value, price, symbol.tickSize);
  for (let i = Math.max(0, known - 1, firstAfter(then, data)); i < bars.length - 1; i++) {
    const bar = bars[i]!;
    const [open, high, low, close] = [seen(bar.open), seen(bar.high), seen(bar.low), seen(bar.close)];
    // Before the first one nobody knows a price, but it can prove a crossing by itself.
    const before = i ? seen(bars[i - 1]!.close) : open;
    if (when !== 'down' && high >= price && (before < price || open < price || (low < price && close >= price))) {
      return true;
    }
    if (when !== 'up' && low <= price && (before > price || open > price || (high > price && close <= price))) {
      return true;
    }
  }
  return false;
}
