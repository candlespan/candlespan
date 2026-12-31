import { intervalMs, isCalendarInterval, parseInterval } from '../interval.ts';
import { fromZoned, toZoned } from '../scale/time-zone.ts';
import type { Interval } from '../types.ts';
import { countFirst } from './count.ts';
import { endOf, startOf } from './periods.ts';
import { aheadOf } from './week.ts';

const DAY = 86_400_000;

/** The number of a bar, also of one that is not there yet. */
export interface PlaceOfTime {
  readonly index: number;
  /** Nobody has told when this market is open, so it can turn out to be another one. */
  readonly approximate: boolean;
}

export interface Places {
  /** Where a time stands that was set on `from`. Null: before the first bar, where nobody can count. */
  indexOf(time: number, from: Interval): PlaceOfTime | null;
  /** Null: before the first bar. */
  timeOf(index: number): number | null;
}

/**
 * From a time to a place and back. `timezone` is that of the exchange.
 * shortcut: the bars after the last one are those of a usual week, also on holidays, and all of them are marked as approximate. Count by the
 * trading hours of the symbol once it has some. `complete`: no older bars are left, so nothing was traded before the first one.
 * `fromSunday`: see `weekFromSunday`.
 */
export function placesOf(
  bars: readonly { readonly time: number }[],
  interval: Interval,
  timezone: string,
  { complete = false, fromSunday = false }: { readonly complete?: boolean; readonly fromSunday?: boolean } = {},
): Places {
  const last = bars.length - 1;
  const step = intervalMs(interval);
  const isCalendar = isCalendarInterval(interval);
  const { count, unit } = parseInterval(interval);
  const startOfBar = (time: number) => startOf(time, interval, fromSunday);
  const monthOf = (time: number) => new Date(time).getUTCFullYear() * 12 + new Date(time).getUTCMonth();

  const ahead = aheadOf(bars, interval, isCalendar ? 'UTC' : timezone);

  const after = (time: number): number => {
    if (ahead) {
      return ahead.until(time);
    }
    const from = bars[last]!.time;
    return unit === 'M'
      ? Math.floor((monthOf(time) - monthOf(from)) / count)
      : Math.floor((time - startOfBar(from)) / step);
  };
  /** Whether a period before the first bar that ends then has the first trade in it, so that it stands at that bar. */
  const hasFirst = (ends: number) => complete && startOfBar(bars[0]!.time) < ends;
  // Of several days in one bar only the exchange knows over which weekend it has counted them.
  const isCounted = unit === 'D' && count > 1;
  /** The last bar that is not newer. A guess too if the time has none: nobody has traded, or it was one for a holiday that nobody knew of. */
  const notNewer = (time: number, from: Interval, isGuess: boolean): PlaceOfTime | null => {
    const later = time > bars[last]!.time ? after(time) : 0;
    if (later > 0) {
      return { index: last + later, approximate: true };
    }
    const index = countFirst(bars.length, (i) => startOfBar(bars[i]!.time) <= time) - 1;
    if (index < 0) {
      return hasFirst(endOf(time, from, fromSunday)) ? { index: 0, approximate: isGuess } : null;
    }
    const { time: begins } = bars[index]!;
    const isBetween = !isCounted && time >= Math.max(endOf(begins, interval, fromSunday), begins + intervalMs(from));
    return { index, approximate: isGuess || isBetween };
  };

  const timeOf = (index: number): number | null => {
    if (index < 0 || last < 0) {
      return null;
    }
    if (index <= last) {
      return bars[index]!.time;
    }
    if (ahead) {
      return ahead.timeOf(index - last);
    }
    const { time } = bars[last]!;
    if (unit !== 'M') {
      return time + (index - last) * step;
    }
    const date = new Date(time);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + (index - last) * count);
  };

  return {
    indexOf(time, from) {
      if (last < 0 || !Number.isFinite(time)) {
        return null;
      }
      const isDated = isCalendarInterval(from);
      if (!isDated) {
        // The date on the clock of the exchange. An evening can belong to the next day, and nothing here tells.
        return isCalendar
          ? notNewer(Math.floor(toZoned(time, timezone) / DAY) * DAY, from, true)
          : notNewer(time, from, false);
      }
      if (isCalendar && intervalMs(from) <= step) {
        return notNewer(from === interval ? startOfBar(time) : time, from, false);
      }
      // Something longer on something shorter: the first bar of that day, week or month.
      const [begins, ends] = [startOf(time, from, fromSunday), endOf(time, from, fromSunday)].map((each) =>
        isCalendar ? each : fromZoned(each, timezone),
      ) as [number, number];
      if (begins > startOfBar(bars[last]!.time)) {
        const next = after(begins - 1) + 1;
        // Closed on all of it, as below.
        return { index: last + (timeOf(last + next)! < ends ? next : next - 1), approximate: true };
      }
      const first = countFirst(bars.length, (i) => startOfBar(bars[i]!.time) < begins);
      if (first === 0 && startOfBar(bars[0]!.time) > begins && !hasFirst(ends)) {
        return null;
      }
      // Closed on all of it: the last bar before it.
      const isClosed = first > last || startOfBar(bars[first]!.time) >= ends;
      return { index: isClosed ? first - 1 : first, approximate: !isCalendar };
    },
    timeOf,
  };
}
