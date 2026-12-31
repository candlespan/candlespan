import { divides } from '../building/session-starts.ts';
import { intervalMs, parseInterval } from '../interval.ts';
import type { Interval, IntervalUnit } from '../types.ts';
import type { ForeignSymbol } from './foreign-types.ts';
import { toInterval } from './resolution.ts';

/**
 * The intervals that can be shown, in the order the datafeed lists them.
 * Each with the interval it has to be built from, or null when the datafeed delivers it.
 */
export function intervalSources(
  symbol: ForeignSymbol,
  resolutions: readonly string[],
  sessionStarts: readonly number[],
): Map<Interval, Interval | null> {
  const parse = (list: readonly string[]) => list.map(toInterval).filter((interval) => interval !== null);
  const listed = parse(resolutions);
  const seconds = (symbol.seconds_multipliers ?? []).map((count) => `${count}S`);
  // The multipliers may name intervals that are not listed. Those are not offered, but bars can be built from them.
  const served = [...listed, ...parse([...seconds, ...(symbol.intraday_multipliers ?? []), '1D'])].filter((interval) =>
    isServed(symbol, interval),
  );
  const sources = new Map<Interval, Interval | null>();
  for (const interval of listed) {
    const source = sourceFor(interval, served, sessionStarts);
    if (served.includes(interval)) {
      sources.set(interval, null);
    } else if (source) {
      sources.set(interval, source);
    }
  }
  return sources;
}

function isServed(symbol: ForeignSymbol, interval: Interval): boolean {
  const { count, unit } = parseInterval(interval);
  const includes = (multipliers: readonly string[], value = count) => multipliers.map(Number).includes(value);
  // An empty or missing list of seconds or minutes means the datafeed answers any of them.
  const answers = (multipliers: readonly string[] | undefined, value = count) =>
    !multipliers?.length || includes(multipliers, value);
  switch (unit) {
    case 's':
      return !!symbol.has_seconds && answers(symbol.seconds_multipliers);
    case 'm':
    case 'h':
      return !!symbol.has_intraday && answers(symbol.intraday_multipliers, unit === 'h' ? count * 60 : count);
    case 'D':
      return (symbol.has_daily ?? true) && includes(symbol.daily_multipliers ?? ['1']);
    case 'W':
      return !!symbol.has_weekly_and_monthly && includes(symbol.weekly_multipliers ?? ['1']);
    case 'M':
      return !!symbol.has_weekly_and_monthly && includes(symbol.monthly_multipliers ?? ['1']);
  }
}

const DAY = 86_400_000;
const SOURCE_UNITS: Partial<Record<IntervalUnit, readonly IntervalUnit[]>> = { s: ['s'], m: ['m'], h: ['m', 'h'] };

/**
 * The largest served interval that the target can be built from. `sessionStarts` are times on the exchange clock.
 * It has to divide every one of them too.
 */
export function sourceFor(
  target: Interval,
  served: readonly Interval[],
  sessionStarts: readonly number[],
): Interval | null {
  const { count, unit } = parseInterval(target);
  // More days, or more weeks, are counted across holidays that only the exchange knows.
  if (unit === 'M' || (unit === 'W' && count === 1)) {
    return served.includes('1D') ? '1D' : null;
  }
  const length = intervalMs(target);
  // The count restarts every session, so a longer bar would hold less than it says.
  if (length > DAY) {
    return null;
  }
  return served
    .filter(
      (source) =>
        SOURCE_UNITS[unit]?.includes(parseInterval(source).unit) && divides(source, [length, ...sessionStarts]),
    )
    .reduce<Interval | null>((best, source) => (best && intervalMs(best) >= intervalMs(source) ? best : source), null);
}
