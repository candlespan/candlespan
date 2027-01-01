import type { SymbolSearch } from '../symbol-search.ts';
import { foreignCall } from './foreign-call.ts';
import type { ForeignDatafeed, ForeignSearchItem } from './foreign-types.ts';
import { whenReady } from './when-ready.ts';

/** Lets the symbol search use the one of an existing TradingView-style datafeed. */
export function searchFromTradingViewDatafeed(
  feed: ForeignDatafeed & Required<Pick<ForeignDatafeed, 'searchSymbols'>>,
): SymbolSearch {
  return async (text, signal) => {
    await whenReady(feed, signal);
    const items = await foreignCall<ForeignSearchItem[]>(signal, (resolve) => {
      // For plain JavaScript.
      if (!feed.searchSymbols) {
        throw new Error('The datafeed has no method "searchSymbols"');
      }
      // Empty: on any exchange, and of any type.
      return feed.searchSymbols(text, '', '', resolve);
    });
    // The symbol search tells what is wrong with an answer.
    if (!Array.isArray(items)) {
      return items;
    }
    return items.map((item?: ForeignSearchItem) => ({
      // The short name alone can be another instrument on another exchange.
      symbol: (item?.ticker || item?.full_name || item?.symbol) as string,
      name: item?.symbol,
      description: item?.description,
      exchange: item?.exchange,
    }));
  };
}
