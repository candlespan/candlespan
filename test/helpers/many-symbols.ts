import { generateBars } from './bars.ts';
import { FakeDatafeed } from './fake-datafeed.ts';

/** A datafeed that knows every symbol, with 300 bars in each interval. */
export function manySymbols(): FakeDatafeed {
  const feed = new FakeDatafeed();
  const intervals = ['1m', '5m', '15m', '1h', '4h', '1D'] as const;
  feed.resolveSymbol = async (symbol) => ({ ...feed.info, id: symbol, name: symbol, intervals: [...intervals] });
  feed.getBars = async ({ before }) => (before === undefined ? generateBars(300, { step: 86_400_000 }) : []);
  return feed;
}
