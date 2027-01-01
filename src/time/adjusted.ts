import { intervalMs, isCalendarInterval } from '../interval.ts';
import { toZoned } from '../scale/time-zone.ts';
import type { Bar, Interval, SymbolInfo } from '../types.ts';
import { countFirst } from './count.ts';
import { weekFromSunday } from './hours.ts';
import { endOf, startOf } from './periods.ts';

/** A bar as it was when something was put on the chart at a price. */
export interface LastBar {
  readonly time: number;
  readonly interval: Interval;
  readonly open: number;
}

/** More than this, as a share of the price, and it is no longer the same market or the same count of shares. */
const OUTSIDE = 0.03;

/** On the clock of the exchange. Days are stamped with a date there, and hours with a moment. */
export function periodOf(
  time: number,
  interval: Interval,
  timezone: string,
  fromSunday: boolean,
): { readonly start: number; readonly end: number } {
  if (isCalendarInterval(interval)) {
    return { start: startOf(time, interval, fromSunday), end: endOf(time, interval, fromSunday) };
  }
  const start = toZoned(time, timezone);
  return { start, end: start + intervalMs(interval) };
}

/**
 * A split changes all prices of the past, and another exchange has others. Both show in the bar of then: 'changed' if its
 * open is more than 3 % outside of what the bars of its period have now. 'unknown' if these bars are not all loaded.
 */
export function pricesSince(
  lastBar: LastBar,
  bars: readonly Bar[],
  {
    interval,
    complete,
    symbol: { timezone, hours },
  }: {
    readonly interval: Interval;
    readonly complete: boolean;
    readonly symbol: Pick<SymbolInfo, 'timezone' | 'hours'>;
  },
): 'same' | 'changed' | 'unknown' {
  // Only a day needs the clock of the exchange. In autumn that clock shows an hour twice, and these are two bars.
  const zone = isCalendarInterval(interval) || isCalendarInterval(lastBar.interval) ? timezone : 'UTC';
  const fromSunday = weekFromSunday(hours);
  const then = periodOf(lastBar.time, lastBar.interval, zone, fromSunday);
  const at = (index: number) => periodOf(bars[index]!.time, interval, zone, fromSunday);
  const first = countFirst(bars.length, (index) => at(index).end <= then.start);
  let [low, high] = [Infinity, -Infinity];
  for (let i = first; i < bars.length && at(i).start < then.end; i++) {
    low = Math.min(low, bars[i]!.low);
    high = Math.max(high, bars[i]!.high);
  }
  // Half of a day says nothing about its open.
  const isWhole = first > 0 || complete || (bars.length > 0 && at(0).start <= then.start);
  if (low > high || !isWhole) {
    return 'unknown';
  }
  const { open } = lastBar;
  return open > high + OUTSIDE * Math.abs(high) || open < low - OUTSIDE * Math.abs(low) ? 'changed' : 'same';
}
