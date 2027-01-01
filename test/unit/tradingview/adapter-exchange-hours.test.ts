import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader } from '../../../src/data/loader.ts';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';
import { flush } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const DAY = 86_400_000;

/** A US stock in winter: weekdays 14:30 to 21:00 UTC, one bar per step up to `now`. */
function sessions(first: number, now: number, step: number, holidays: number[] = []): Bar[] {
  const bars: Bar[] = [];
  for (let day = first; day <= now; day += DAY) {
    if ([0, 6].includes(new Date(day).getUTCDay()) || holidays.includes(day)) {
      continue;
    }
    const open = day + 14.5 * 3_600_000;
    for (let time = open; time < open + 6.5 * 3_600_000 && time <= now; time += step) {
      bars.push(bar(time));
    }
  }
  return bars;
}

/** Loads everything from a datafeed that answers strictly by from/to, with noData for every empty window. */
async function loadAll(now: number, interval: Interval, resolution: string, all: Bar[]) {
  vi.setSystemTime(now);
  const feed = new FakeForeignDatafeed();
  feed.supported = [resolution];
  feed.symbol.has_seconds = true;
  feed.getBars = (symbol, res, period, onResult) => {
    feed.requests.push({ symbol, resolution: res, period });
    const bars = all.filter((b) => b.time >= period.from * 1000 && b.time < period.to * 1000);
    onResult(bars, { noData: !bars.length });
  };
  const loader = new Loader(fromTradingViewDatafeed(feed), {
    onBars: () => {},
    onState: () => {},
    onError: (error) => {
      throw error;
    },
  });
  loader.load('AAPL', interval);
  await flush();
  let count = -1;
  let requests = 0;
  while (loader.bars.length > count) {
    count = loader.bars.length;
    requests = feed.requests.length;
    loader.needOlder();
    await flush();
  }
  const loadedBars = loader.bars.length;
  loader.destroy();
  return { loadedBars, atTheEnd: feed.requests.length - requests };
}

test('1m on a Monday afternoon loads across every closed night and weekend', async () => {
  const now = Date.UTC(2026, 2, 2, 20); // 15:00 in New York
  const all = sessions(Date.UTC(2026, 0, 2), now, 60_000);
  expect(all).toHaveLength(16_321);
  expect(await loadAll(now, '1m', '1', all)).toEqual({ loadedBars: 16_321, atTheEnd: 4 });
});

test('1m on a Sunday shows the last week', async () => {
  const now = Date.UTC(2026, 2, 1, 12);
  const all = sessions(Date.UTC(2026, 1, 23), now, 60_000);
  expect(await loadAll(now, '1m', '1', all)).toEqual({ loadedBars: 5 * 390, atTheEnd: 4 });
});

test('1s loads across a long weekend', async () => {
  const now = Date.UTC(2026, 1, 17, 14, 40); // Tuesday, after a Monday holiday
  const all = sessions(Date.UTC(2026, 1, 13), now, 1000, [Date.UTC(2026, 1, 16)]);
  expect(await loadAll(now, '1s', '1S', all)).toEqual({ loadedBars: all.length, atTheEnd: 7 });
});
