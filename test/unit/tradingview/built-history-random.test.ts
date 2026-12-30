import { expect, test } from 'vitest';
import { Loader } from '../../../src/data/loader.ts';
import { buildBars } from '../../../src/building/build-bars.ts';
import { buildFeed } from '../../../src/building/built-feed.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import { warnOnce } from '../../../src/building/warn-once.ts';
import type { Interval, SymbolInfo } from '../../../src/types.ts';
import { ArrayDatafeed } from '../../helpers/array-datafeed.ts';
import { firstDifference, MARKETS, marketHistory, naiveBars, newYorkMinutes } from '../../helpers/markets.ts';

const settled = () => new Promise(setImmediate); // nothing here waits for time to pass

const STEPS: [Interval, number][] = [
  ['5m', 5],
  ['15m', 15],
  ['1h', 60],
  ['2h', 120],
  ['4h', 240],
];

// Both clock changes of 2026. The windows are wider than the trades, so that a walk over them starts before the first bar.
const minutes = [
  ...newYorkMinutes('2026-02-25T05:00Z', '2026-03-22T04:00Z'),
  ...newYorkMinutes('2026-10-19T04:00Z', '2026-12-01T05:00Z'),
];

test.each(MARKETS.map((market, i) => ({ ...market, market, i })))(
  '$name: built at once, page by page and minute by minute',
  async ({ market, i }) => {
    const calendar = parseSession(market.session, market.corrections, 'America/New_York');
    const history = marketHistory(market, minutes, i + 1);
    expect(history.length).toBeGreaterThan(5_000);
    for (const [interval, step] of STEPS) {
      const whole = buildBars(history, interval, calendar);
      expect(firstDifference(whole, naiveBars(market, minutes, history, step))).toBeNull();

      const symbol: SymbolInfo = {
        id: 'X',
        name: 'X',
        tickSize: 0.01,
        timezone: 'America/New_York',
        intervals: [interval],
      };
      const feed = new ArrayDatafeed(history, step === 15 ? 777 : Infinity);
      const datafeed = { resolveSymbol: async () => symbol, ...buildFeed(feed, '1m', calendar, warnOnce()) };
      const loader = new Loader(datafeed, {
        onBars: () => {},
        onState: () => {},
        onError: (error) => {
          throw error;
        },
      });
      loader.load('X', interval);
      await settled();
      for (let count = -1; loader.bars.length > count;) {
        count = loader.bars.length;
        loader.needOlder();
        await settled();
      }
      loader.destroy();
      expect(firstDifference(loader.bars, whole)).toBeNull();
      expect(feed.requests.length).toBeGreaterThan(2);
    }
  },
);
