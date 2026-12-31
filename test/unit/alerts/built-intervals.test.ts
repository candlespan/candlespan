// A built interval has live bars only for who loads its history. The alerts need each price, and listen to what it is built from.
import { afterEach, expect, test, vi } from 'vitest';
import { builtIntervals } from '../../../src/built-intervals.ts';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { Bar, Datafeed } from '../../../src/types.ts';
import { symbol as foreign } from '../../helpers/adapter-chart.ts';
import { row, watcher } from '../../helpers/alert-watcher.ts';
import { bar, NOW } from '../../helpers/alerts-chart.ts';
import { SimulatedDatafeed } from '../../helpers/simulated-datafeed.ts';
import { SimulatedForeignDatafeed } from '../../helpers/simulated-foreign-datafeed.ts';

const minutes = () =>
  new SimulatedDatafeed([bar(0, 99)], {
    id: 'AAPL',
    name: 'AAPL',
    tickSize: 0.01,
    timezone: 'UTC',
    hours: '24/7',
    intervals: ['1m'],
  });
afterEach(() => void vi.useRealTimers());

/** A chart of `interval` with an alert at 100 that was made on its last bar. */
async function chartOf(datafeed: Datafeed, interval: '1m' | '5m' | '15m' | '30m') {
  const chart = watcher(row(100, { bar: { interval, time: NOW, open: 99 } }));
  Object.assign(chart.now.feed, { datafeed });
  await chart.show({ bars: [bar(0, 99)], interval });
  return chart;
}
type Market = { tick(bar: Bar): void };
const pricesOf = async (chart: Awaited<ReturnType<typeof chartOf>>, market: Market, ...bars: Bar[]) => {
  for (const each of bars) {
    market.tick(each);
    await chart.send(); // an answer for the bars between
  }
  return [chart.errors, chart.reasons(), chart.told.map(({ fired }) => fired?.price)];
};

test.each([
  ['the same bar of a minute', [bar(1, 99), bar(1, 101)], [101]],
  ['the next one', [bar(1, 99), bar(2, 101)], [101]],
  ['one after minutes without a trade', [bar(1, 99), bar(4, 101)], [101]],
  ['one of the next built bar', [bar(1, 99), bar(6, 101)], [101]],
  ['none', [bar(1, 99), bar(2, 98)], []],
  ['none, not even a late one of a minute before', [bar(2, 99), bar(1, 101)], []],
  // The chart has shown 99 before.
  ['the first price', [bar(0, 101), bar(1, 102)], [101]],
  ['the first one, in the next built bar', [bar(5, 101)], [101]],
])('on a chart of 5m built from 1m an alert fires with %s', async (_, bars, prices) => {
  const market = minutes();
  const chart = await chartOf(builtIntervals(market, { '5m': '1m' }), '5m');
  expect(await pricesOf(chart, market, ...bars)).toEqual([[], [null], prices]);
  chart.here.end();
  expect(market.listeners.size).toBe(0);
});

test('the first price that comes long after the chart has shown one counts only when nothing was lost in between', async () => {
  for (const [between, prices] of [
    [[], [101]],
    [[bar(4, 99)], [101]],
    [[bar(4, 101)], []],
    // In the minute in which the alert began to wait.
    [[bar(0, 101)], []],
  ] as const) {
    const market = minutes();
    const chart = await chartOf(builtIntervals(market, { '5m': '1m' }), '5m');
    for (const each of between) {
      market.past.splice(each.time === NOW ? 0 : 1, 1, each);
    }
    expect(await pricesOf(chart, market, bar(9, 101))).toEqual([[], [null], prices]);
  }
});

test.each<[string, Bar[], Bar[], Bar[], number[]]>([
  ['in the middle of a built bar', [bar(0, 101), bar(1, 97), bar(2, 98), bar(3, 99)], [], [bar(4, 101)], [101]],
  ['after a quiet minute', [bar(1, 98), bar(2, 99)], [], [bar(4, 101)], [101]],
  // What the datafeed has not sent is only in its history.
  ['after a price that was lost', [bar(1, 99)], [bar(2, 101)], [bar(3, 102)], []],
  // Some datafeeds send their last bars again first.
  ['when an old minute comes first', [bar(-1, 101), bar(0, 99)], [], [bar(-1, 101), bar(0, 99)], []],
  ['when one of the same built bar comes first', [bar(1, 101), bar(2, 99)], [], [bar(1, 101), bar(2, 99)], []],
])('the price that the chart shows is of the newest minute: %s', async (_, past, lost, bars, prices) => {
  const market = minutes();
  market.past.splice(0, 1, ...past);
  const chart = await chartOf(builtIntervals(market, { '5m': '1m' }), '5m');
  market.past.push(...lost);
  expect(await pricesOf(chart, market, ...bars)).toEqual([[], [null], prices]);
});

test('without a history of the minutes an alert waits for a price to compare with', async () => {
  for (const isDown of [true, false]) {
    const market = minutes();
    market.getBars = async () => {
      if (isDown) {
        throw new Error('busy');
      }
      return [];
    };
    const chart = await chartOf(builtIntervals(market, { '5m': '1m' }), '5m');
    expect(chart.reasons()).toEqual(['waiting']);
    expect(await pricesOf(chart, market, bar(1, 101), bar(1, 99))).toEqual([[], [null], [99]]);
  }
});

/** A chart whose question for the newest minutes waits for its answer. */
async function asking() {
  const market = minutes();
  let answer!: (bars: Bar[]) => void;
  market.getBars = () => new Promise((resolve) => void (answer = resolve));
  const chart = await chartOf(builtIntervals(market, { '5m': '1m' }), '5m');
  return { market, chart, answer: (bars: Bar[]) => (answer(bars), chart.send()) };
}

test('a price that comes before the history of the minutes is there counts as soon as it is', async () => {
  const { market, chart, answer } = await asking();
  const seen = bar(0, 101);
  expect(await pricesOf(chart, market, bar(-1, 102), seen)).toEqual([[], [null], []]);
  // Some datafeeds have one object for all prices.
  Object.assign(seen, { close: 98 });
  const then = chart.clock.now();
  chart.clock.advance(2000);
  await answer([bar(-1, 102), bar(0, 99)]);
  expect(chart.told.map(({ fired }) => fired)).toEqual([{ price: 101, time: NOW + then }]);
});

test('a lost connection meanwhile ends what was seen, and so does the end of the chart', async () => {
  const lost = await asking();
  await pricesOf(lost.chart, lost.market, bar(0, 99));
  for (const { handlers } of lost.market.listeners) {
    handlers.onDisconnect();
  }
  await lost.answer([bar(0, 99)]);
  expect(await pricesOf(lost.chart, lost.market, bar(1, 101))).toEqual([[], [null], []]);
  const left = await asking();
  await pricesOf(left.chart, left.market, bar(0, 101));
  left.chart.here.end();
  await left.answer([bar(0, 99)]);
  expect([left.chart.told, left.market.listeners.size]).toEqual([[], 0]);
});

test('a built day of an exchange in the east begins before the time that its bar has', async () => {
  const day = bar(0, 99).time - (bar(0, 99).time % 86_400_000);
  const market = minutes();
  market.past[0] = { ...bar(0, 99), time: day - 7_200_000 };
  const chart = watcher(row(100, { bar: { interval: '1D', time: day, open: 99 } }));
  Object.assign(chart.now.feed, { datafeed: builtIntervals(market, { '1D': '1m' }) });
  await chart.show({ bars: [{ ...bar(0, 99), time: day }], interval: '1D' });
  expect(await pricesOf(chart, market, { ...bar(0, 101), time: day - 3_600_000 })).toEqual([[], [null], [101]]);
});

test('also with a wrapper of the page around it, and on an interval that is not built', async () => {
  for (const interval of ['5m', '1m'] as const) {
    const market = minutes();
    const chart = await chartOf({ ...builtIntervals(market, { '5m': '1m' }) }, interval);
    expect(await pricesOf(chart, market, bar(1, 99), bar(1, 101))).toEqual([[], [null], [101]]);
  }
});

test('and on what a TradingView datafeed gets built', async () => {
  vi.setSystemTime(NOW);
  const market = new SimulatedForeignDatafeed([bar(0, 99)], { ...foreign, name: 'AAPL' });
  const chart = await chartOf(fromTradingViewDatafeed(market, { builtIntervals: true }), '15m');
  expect(await pricesOf(chart, market, bar(1, 99), bar(1, 101))).toEqual([[], [null], [101]]);
});

test('and on what is built by the datafeed inside of another one that builds', async () => {
  vi.setSystemTime(NOW);
  for (const [interval, from] of [
    ['15m', { '5m': '1m' }], // only the inner one builds it
    ['30m', { '30m': '15m' }], // both of them
  ] as const) {
    const market = new SimulatedForeignDatafeed([bar(0, 99)], { ...foreign, name: 'AAPL' });
    const inner = fromTradingViewDatafeed(market, { builtIntervals: true });
    const chart = await chartOf(builtIntervals(inner, from), interval);
    expect(await pricesOf(chart, market, bar(1, 99), bar(1, 101))).toEqual([[], [null], [101]]);
  }
});
