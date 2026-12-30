import type { Datafeed } from '../src/types.ts';
import { binanceRest } from './binance-rest.ts';
import { binanceStream } from './binance-stream.ts';

// Public market data of Binance, no key. Whoever ships this has to check Binance's terms.

/** `fetch` has to work without its owner, so the browser's own is passed in bound. */
export function createBinanceDatafeed(network: { fetch: typeof fetch; WebSocket: typeof WebSocket }): Datafeed {
  return { ...binanceRest(network.fetch), subscribeBars: binanceStream(network.WebSocket) };
}
