import { BUILT_FROM, type BuildingDatafeed } from '../data/built-from.ts';
import { ANSWER_LIMIT, type LimitedDatafeed } from '../data/time-limit.ts';
import type { Datafeed, Interval, SymbolInfo } from '../types.ts';
import type { BarFeed } from '../building/bar-feed.ts';
import { foreignCall } from './foreign-call.ts';
import type { ForeignDatafeed, ForeignSymbol } from './foreign-types.ts';
import { offeredFeeds } from './offered-feeds.ts';
import { servedFeed } from './served-feed.ts';
import { symbolsInUse } from '../building/symbols-in-use.ts';
import { warnOnce } from '../building/warn-once.ts';
import { tradingHours } from './trading-hours.ts';
import { whenReady } from './when-ready.ts';

/** Datafeeds read their own fields from the foreign object, so it goes back untouched. */
interface Resolved {
  foreign: ForeignSymbol;
  feeds: ReadonlyMap<Interval, BarFeed>;
}

export interface AdapterOptions {
  /**
   * Intervals that the datafeed lists but does not serve are built from its smaller bars, for example `1W` from days.
   * Default: they are not offered.
   */
  readonly builtIntervals?: boolean | undefined;
}

/** Lets a chart use an existing TradingView-style datafeed. */
export function fromTradingViewDatafeed(
  feed: ForeignDatafeed,
  { builtIntervals = false }: AdapterOptions = {},
): Datafeed {
  const symbols = symbolsInUse<Resolved>();
  const warn = warnOnce();

  const served = servedFeed(feed, (symbol) => symbols.of(symbol).foreign);

  const feedFor = ({ symbol, interval }: { symbol: SymbolInfo; interval: Interval }) =>
    symbols.of(symbol).feeds.get(interval) ?? served;

  const datafeed: LimitedDatafeed & BuildingDatafeed = {
    [ANSWER_LIMIT]: 600_000,
    [BUILT_FROM]: (request) => feedFor(request).source,

    async resolveSymbol(name, signal) {
      const config = await whenReady(feed, signal);
      const symbol = await foreignCall<ForeignSymbol>(signal, (resolve, reject) =>
        feed.resolveSymbol(name, resolve, reject),
      );
      const id = symbol.ticker || symbol.full_name || symbol.name;
      if (!id) {
        throw new Error(`Symbol "${name}" has neither ticker nor name`);
      }
      const resolutions = symbol.supported_resolutions ?? config?.supported_resolutions ?? [];
      const feeds = offeredFeeds(id, symbol, resolutions, served, builtIntervals, warn);
      const info: SymbolInfo = {
        id,
        name: symbol.name || id,
        tickSize: symbol.minmov / symbol.pricescale,
        timezone: symbol.timezone,
        intervals: [...feeds.keys()],
        delayed: delayOf(symbol),
      };
      const hours = tradingHours(symbol);
      if (hours) {
        info.hours = hours;
      }
      symbols.add(info, { foreign: symbol, feeds });
      return info;
    },

    async getBars(request, signal) {
      return feedFor(request).getBars(request, signal);
    },

    subscribeBars(request, handlers) {
      return feedFor(request).subscribeBars(request, handlers);
    },
  };
  return datafeed;
}

/** Their `delay` is in seconds, and -1 stands for prices of the end of the day. */
function delayOf({ data_status: status, delay }: ForeignSymbol): SymbolInfo['delayed'] {
  if (status === 'endofday' || delay === -1) {
    return 'end-of-day';
  }
  return delay ? delay * 1000 : status === 'delayed_streaming';
}
