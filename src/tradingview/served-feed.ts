import type { SymbolInfo } from '../types.ts';
import type { BarFeed } from '../building/bar-feed.ts';
import { foreignBar } from '../building/foreign-bar.ts';
import type { ForeignDatafeed, ForeignSymbol } from './foreign-types.ts';
import { fetchHistory } from './history.ts';
import { toResolution } from './resolution.ts';

// Shared by all adapters: two of them may wrap the same datafeed, which tells listeners apart by id.
let subscriptions = 0;

/** The intervals that the datafeed delivers itself. */
export function servedFeed(feed: ForeignDatafeed, foreign: (symbol: SymbolInfo) => ForeignSymbol): BarFeed {
  return {
    async getBars({ symbol, interval, before, limit }, signal) {
      return fetchHistory(feed, foreign(symbol), { interval, before, limit }, signal);
    },

    subscribeBars({ symbol, interval }, handlers) {
      const target = foreign(symbol);
      const listenerId = `candlespan-${++subscriptions}`;
      let active = true;
      let listening = true;
      const unsubscribe = () => {
        active = false;
        // Also after a failure: the datafeed may have kept the listener.
        if (!listening) {
          return;
        }
        listening = false;
        const unsubscribed: unknown = feed.unsubscribeBars(listenerId);
        Promise.resolve(unsubscribed).catch((error: unknown) => console.warn('candlespan: unsubscribe failed', error));
      };
      try {
        const subscribed: unknown = feed.subscribeBars(
          target,
          toResolution(interval),
          (bar) => {
            if (active) {
              handlers.onBar(foreignBar(bar));
            }
          },
          listenerId,
          // The datafeed dropped its cache: a gap repair keeps live bars from being appended over a hole.
          () => {
            if (active) {
              handlers.onDisconnect();
            }
            if (active) {
              handlers.onReconnect();
            }
          },
        );
        // An `async` subscribeBars fails only after the loader has its unsubscribe function, too late for its
        // retry. Disconnecting is what is left: the chart says it is not live until it is loaded again.
        Promise.resolve(subscribed).catch((error: unknown) => {
          if (!active) {
            return;
          }
          active = false;
          console.warn('candlespan: subscribeBars failed', error);
          handlers.onDisconnect();
        });
      } catch (error) {
        try {
          unsubscribe();
        } catch (second) {
          console.warn('candlespan: unsubscribe failed', second);
        }
        throw error;
      }
      return unsubscribe;
    },
  };
}
