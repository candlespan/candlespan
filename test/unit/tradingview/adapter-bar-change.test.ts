import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { at, M, market, openChart, START, symbol } from '../../helpers/adapter-chart.ts';
import { bar } from '../../helpers/bars.ts';
import { live, tick } from '../../helpers/loader-setup.ts';
import { SimulatedForeignDatafeed } from '../../helpers/simulated-foreign-datafeed.ts';

// A bar that closes while an answer of the server is on its way.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Minute 3000 closes in 100 ms, and an answer comes 300 ms after the server has read its data. */
function nearTheEnd(feed: SimulatedForeignDatafeed, fast = 0) {
  vi.setSystemTime(START + 3001 * M - 100 + fast);
  feed.reply = ({ answer }) => void setTimeout(() => answer(true), 300);
}

/** The last trade of the minute, and then two in the next one. */
async function change(feed: SimulatedForeignDatafeed) {
  await tick(0.05);
  feed.tick(at(3000, 107));
  await tick(0.06);
  feed.tick(at(3001, 104));
  await tick(1);
  feed.tick(at(3001, 105));
  await tick(600);
}

test.each([
  ['', 0],
  [', on a device whose clock is 2 seconds fast', 2000],
])('a load over the change of a bar shows the last price of the closed one%s', async (_name, fast) => {
  const feed = market(3000);
  nearTheEnd(feed, fast);
  const { loader, errors, state } = await openChart(feed, '1m');
  await change(feed);
  expect([state(), errors]).toEqual([live, []]);
  expect(loader.bars.slice(-2)).toEqual([at(3000, 107), at(3001, 105)]);
});

test('a load of an interval that is built from bars of which one closes', async () => {
  const feed = market(3000);
  nearTheEnd(feed);
  const { loader, errors, state } = await openChart(feed, '15m');
  await change(feed);
  expect([state(), errors]).toEqual([live, []]);
  expect(loader.bars.at(-1)).toMatchObject({ high: 107, close: 105, volume: 2 });
});

test('a reconnect over the change of a bar keeps the last price, which came live', async () => {
  const feed = market(3000);
  const { loader, errors, state } = await openChart(feed, '1m');
  feed.tick(at(3000, 101));
  nearTheEnd(feed);
  feed.outage([]);
  await change(feed);
  expect([state(), errors]).toEqual([live, []]);
  expect(loader.bars.slice(-2)).toEqual([at(3000, 107), at(3001, 105)]);
});

const second = (i: number) => bar(START + i * 1000, 100 + (i % 7));

// The server reads its data halfway.
test.each([0, 4].flatMap((slow) => [300, 1000, 1500, 2100, 3000, 5000].map((latency) => [latency, slow] as const)))(
  'a chart of seconds loads while something trades every second, an answer takes %d ms and the clock is %d s slow',
  async (latency, slow) => {
    vi.setSystemTime(START + (3000 - slow) * 1000);
    const feed = new SimulatedForeignDatafeed(
      Array.from({ length: 3001 }, (_, i) => second(i)),
      {
        ...symbol,
        supported_resolutions: ['1S'],
        has_seconds: true,
        seconds_multipliers: ['1'],
      },
    );
    const { getBars } = feed;
    let requests = 0;
    feed.getBars = (...args) => void setTimeout(() => (requests++, getBars.apply(feed, args)), latency / 2);
    feed.reply = ({ answer }) => void setTimeout(() => answer(true), latency / 2);
    const { loader, errors, state } = await openChart(feed, '1s');
    for (let i = 3001; i <= 3120; i++) {
      await tick(1);
      feed.tick(second(i));
    }
    expect(errors.map(({ message }) => message)).toEqual([]);
    expect([state(), loader.bars.at(-1)]).toEqual([live, second(3120)]);
    expect(requests).toBeLessThan(10);
  },
);
