import type { BarFeed } from './building/bar-feed.ts';
import { buildFeed } from './building/built-feed.ts';
import { calendarOf } from './building/calendar-of.ts';
import { divides, sessionStarts } from './building/session-starts.ts';
import { symbolsInUse } from './building/symbols-in-use.ts';
import { warnOnce } from './building/warn-once.ts';
import { BUILT_FROM, type BuildingDatafeed } from './data/built-from.ts';
import { openSubscription } from './data/subscription.ts';
import { checkSymbol, copySymbol } from './data/symbol.ts';
import { ANSWER_LIMIT, inTime, type LimitedDatafeed } from './data/time-limit.ts';
import { intervalMs, isCalendarInterval, parseInterval } from './interval.ts';
import { checkHours } from './time/hours.ts';
import type { Datafeed, Interval, SymbolInfo } from './types.ts';

export type { Datafeed, Interval } from './types.ts';

/** Each interval with the one that it is built from: `{ '5m': '1m', '1W': '1D' }`. */
export type BuiltFrom = Readonly<Record<Interval, Interval | undefined>>;

interface Resolved {
  /** The object of the datafeed, which may know it by identity. */
  readonly theirs: SymbolInfo;
  readonly feeds: ReadonlyMap<Interval, BarFeed>;
}

/**
 * The same datafeed with intervals that it does not have, built from smaller ones that it has. Bars begin where the sessions, the
 * days and the weeks of the exchange begin, so all but months need the `hours` of the symbol. Throws for an interval that cannot
 * be built from the one that is named.
 */
export function builtIntervals(datafeed: Datafeed, from: BuiltFrom): Datafeed {
  const pairs = checkedPairs(from);
  const symbols = symbolsInUse<Resolved>();
  const warn = warnOnce();

  const own: BarFeed = {
    getBars({ symbol, interval, before, limit }, signal) {
      const request = { symbol: symbols.of(symbol).theirs, interval, limit, ...(before !== undefined && { before }) };
      return inTime(datafeed, (each) => datafeed.getBars(request, each), signal);
    },
    subscribeBars({ symbol, interval }, handlers) {
      const over = new AbortController();
      const end = openSubscription(datafeed, { symbol: symbols.of(symbol).theirs, interval }, handlers, over.signal);
      return () => {
        over.abort();
        end();
      };
    },
  };
  const feedFor = ({ symbol, interval }: { symbol: SymbolInfo; interval: Interval }) =>
    symbols.of(symbol).feeds.get(interval) ?? own;

  const built: LimitedDatafeed & BuildingDatafeed = {
    // One answer can take many requests, and each of them has the usual limit.
    [ANSWER_LIMIT]: 600_000,
    [BUILT_FROM]({ symbol, interval }) {
      const { source } = feedFor({ symbol, interval });
      // The other datafeed can build some of its own.
      const theirs = { symbol: symbols.of(symbol).theirs, interval: source ?? interval };
      return (datafeed as BuildingDatafeed)[BUILT_FROM]?.(theirs) ?? source;
    },
    async resolveSymbol(name, signal) {
      const theirs = await inTime(datafeed, (each) => datafeed.resolveSymbol(name, each), signal);
      if (checkSymbol(theirs)) {
        return theirs; // the chart says what is wrong with it
      }
      const feeds = feedsFor(copySymbol(theirs), pairs, own, warn);
      const info: SymbolInfo = { ...theirs, ...copySymbol(theirs), intervals: [...theirs.intervals, ...feeds.keys()] };
      symbols.add(info, { theirs, feeds });
      return info;
    },
    getBars: (request, signal) => feedFor(request).getBars(request, signal),
    subscribeBars: (request, handlers) => feedFor(request).subscribeBars(request, handlers),
  };
  return built;
}

/** Those that this symbol does not have and that can be built for it. */
function feedsFor(
  { id, timezone, intervals, hours }: SymbolInfo,
  pairs: readonly (readonly [Interval, Interval])[],
  own: BarFeed,
  warn: (message: string) => void,
): Map<Interval, BarFeed> {
  const flaw = hours ? checkHours(hours) : 'there are none';
  const calendar = hours && !flaw ? calendarOf(hours, timezone) : null;
  const starts = calendar ? sessionStarts(calendar) : [];
  const feeds = new Map<Interval, BarFeed>();
  for (const [target, source] of pairs) {
    if (intervals.includes(target) || !intervals.includes(source)) {
      continue;
    }
    if (!calendar && parseInterval(target).unit !== 'M') {
      warn(
        `candlespan: ${target} of "${id}" is not built, because nobody knows when its bars begin. Its hours: ${flaw}`,
      );
    } else if (!isCalendarInterval(source) && !divides(source, starts)) {
      warn(
        `candlespan: ${target} of "${id}" is not built, because a ${source} bar can reach over the start of a session. Build it from a smaller interval`,
      );
    } else {
      feeds.set(target, buildFeed(own, source, calendar, warn));
    }
  }
  return feeds;
}

function checkedPairs(from: BuiltFrom): [Interval, Interval][] {
  const pairs = Object.entries(from).flatMap(([target, source]) =>
    source === undefined ? [] : [[target, source] as [Interval, Interval]],
  );
  for (const [target, source] of pairs) {
    if (!canBuild(target, source)) {
      throw new RangeError(`"${target}" cannot be built from "${source}"`);
    }
    if (pairs.some(([other]) => other === source)) {
      throw new RangeError(`"${target}" is built from "${source}", which is built too. Name one that the datafeed has`);
    }
  }
  return pairs;
}

/** Several days or weeks are counted over holidays, and only the exchange knows from which day on. */
function canBuild(target: Interval, source: Interval): boolean {
  const [{ count, unit }, small] = [parseInterval(target), parseInterval(source)];
  if (unit === 'M') {
    return source === '1D' || (small.unit === 'M' && small.count < count && count % small.count === 0);
  }
  if (unit === 'W') {
    return count === 1 && source === '1D';
  }
  const length = intervalMs(target);
  // The count begins anew with every session, so nothing is longer than a day.
  return (
    length <= intervalMs('1D') &&
    !isCalendarInterval(source) &&
    intervalMs(source) < length &&
    length % intervalMs(source) === 0
  );
}
