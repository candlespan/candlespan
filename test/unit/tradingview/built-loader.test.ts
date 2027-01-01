import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { builtIntervals } from '../../../src/built-intervals.ts';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import { buildBars } from '../../../src/building/build-bars.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import type { Bar, ChartError, Datafeed, Interval, SymbolInfo } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { flush, live, stale, tick } from '../../helpers/loader-setup.ts';
import { SimulatedForeignDatafeed, type Reply } from '../../helpers/simulated-foreign-datafeed.ts';

// Built intervals with the real adapter and the real Loader.

const M = 60_000;
const START = Date.UTC(2026, 5, 1);
const at = (minute: number, close = 100) => bar(START + minute * M, close);
const upTo = (minute: number) => Array.from({ length: minute + 1 }, (_, i) => at(i));
const calendar = parseSession('24x7', undefined, 'Etc/UTC');

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(minutes: number, wrap = (datafeed: Datafeed): Datafeed => datafeed) {
  vi.setSystemTime(START + minutes * M);
  const feed = new SimulatedForeignDatafeed(upTo(minutes), {
    name: 'X',
    minmov: 1,
    pricescale: 100,
    timezone: 'Etc/UTC',
    session: '24x7',
    supported_resolutions: ['1', '15', '60'],
    has_intraday: true,
    intraday_multipliers: ['1'],
  });
  const datafeed = wrap(fromTradingViewDatafeed(feed, { builtIntervals: true }));
  const chart = async (interval: Interval = '15m') => {
    const states: LoaderState[] = [];
    const errors: ChartError[] = [];
    const loader = new Loader(datafeed, {
      onBars: () => {},
      onState: (state) => states.push(state),
      onError: (error) => errors.push(error),
    });
    loader.load('X', interval);
    await flush();
    const last = () => loader.bars.at(-1)!;
    const state = () => states.at(-1);
    return { loader, last, state, errors };
  };
  /** Trades at their own time, or now for a correction. */
  const trade = (small: Bar) => {
    vi.setSystemTime(Math.max(Date.now(), small.time));
    feed.tick(small);
  };
  const truth = (interval: Interval = '15m'): Bar => buildBars(feed.past, interval, calendar).at(-1)!;
  return { feed, chart, trade, truth };
}

test('a gap over several pages, with a second page that fails once', async () => {
  const { feed, chart, trade, truth } = setup(3000);
  feed.cap = 1000;
  const { loader, last, state } = await chart();
  trade(at(3000));

  const replies: Reply[] = [];
  feed.reply = (reply) => replies.push(reply);
  const missed = Array.from({ length: 1800 }, (_, i) => at(3001 + i));
  vi.setSystemTime(START + 4800 * M);
  feed.outage(missed);
  replies.shift()!.answer(); // the newest page does not reach the loaded bars
  await flush();
  trade(at(4801, 101));
  replies.shift()!.fail();
  await tick(1); // the loader starts over with the newest page
  trade(at(4802, 150));
  trade(at(4803, 90));
  replies.shift()!.answer();
  await flush();
  replies.shift()!.answer();
  await flush();

  expect(state()).toEqual(live);
  expect(last()).toMatchObject({ high: 150, low: 90, close: 90 });
  expect(last()).toEqual(truth());
  expect(loader.bars).toEqual(buildBars(feed.past, '15m', calendar).slice(-loader.bars.length));
});

/** Every chart gets the same symbol object. */
const caching = (datafeed: Datafeed): Datafeed => {
  let symbol: Promise<SymbolInfo> | undefined;
  return { ...datafeed, resolveSymbol: (name, signal) => (symbol ??= datafeed.resolveSymbol(name, signal)) };
};

test.each([
  ['1m', 600, 8],
  ['15m', 2200, 9],
] as const)(
  'a reconnect after a long time without a trade, %s: live, although a window of 100 bars finds nothing',
  async (interval, days, full) => {
    const { feed, chart, trade, truth } = setup(3000);
    const { loader, last, state, errors } = await chart(interval);
    const { length } = loader.bars;
    // It does not say that there is no data, so the adapter looks further back.
    const getBars = feed.getBars.bind(feed);
    let requests = 0;
    feed.getBars = (symbol, resolution, period, onResult, onError) => {
      requests++;
      getBars(symbol, resolution, period, (bars) => onResult(bars, { noData: false }), onError);
    };
    vi.setSystemTime(START + days * 1440 * M);
    feed.outage([]);
    await flush();
    // 9 windows of the small page, those of the full one, and what may be missing at its end.
    expect(requests).toBe(9 + full + 1);
    expect([state(), errors]).toEqual([live, []]);
    expect(loader.bars.length).toBeGreaterThanOrEqual(length);
    expect(last()).toEqual(truth(interval));
    trade(at(days * 1440, 120));
    await flush();
    expect(last()).toEqual(truth(interval));
    expect(state()).toEqual(live);
  },
);

test('a hanging request of another chart with the same symbol object does not stop a live chart', async () => {
  const { feed, chart, trade, truth } = setup(100, caching);
  const first = await chart();
  trade(at(100, 101));
  const hanging: Reply[] = [];
  feed.reply = (reply) => hanging.push(reply);
  const second = await chart();
  trade(at(101, 120));
  expect(first.last()).toEqual(truth());
  for (const minute of [102, 103, 104]) {
    trade(at(minute));
  }
  trade(at(105, 80)); // the next bar
  expect(first.last()).toEqual(truth());
  expect(first.state()).toEqual(live);

  // Its own repair works while the other request still hangs.
  feed.reply = ({ answer }) => answer();
  vi.setSystemTime(START + 107 * M);
  feed.outage([at(106, 130), at(107, 100)]);
  await flush();
  trade(at(108, 101)); // the first live bar since the repair, so the chart asks what came before it
  await flush();
  expect(first.last()).toEqual(truth());
  expect(first.state()).toEqual(live);

  second.loader.destroy();
  await flush();
  trade(at(109, 140));
  expect(first.last()).toEqual(truth());
  hanging[0]!.answer(true);
  await flush();
  trade(at(110, 102));
  expect(first.last()).toEqual(truth());
});

test('a chart that has not heard a live bar yet does not wait for the request of another one', async () => {
  const { feed, chart, trade, truth } = setup(100, caching);
  const first = await chart();
  feed.reply = () => {};
  await chart();
  feed.reply = ({ answer }) => answer();
  trade(at(101, 120)); // newer than its page, so it asks for a repair
  await flush();
  expect(first.last()).toEqual(truth());
  expect(first.state()).toEqual(live);
});

test('a page of another chart that is ahead of the live bars does not close the open bar early', async () => {
  const { feed, chart, trade } = setup(104, caching);
  const first = await chart();
  trade(at(104, 110));
  vi.setSystemTime(START + 104.75 * M);
  const replies: Reply[] = [];
  feed.reply = (reply) => replies.push(reply);
  const second = await chart();
  vi.setSystemTime(START + 105 * M);
  feed.past.splice(-1, 1, at(104, 130), at(105)); // no listener has heard of them yet
  replies.shift()!.answer();
  await flush();
  feed.reply = ({ answer }) => answer();
  trade(at(104, 130)); // the second chart repairs, because its page ends later
  trade(at(105));
  await flush();
  for (const { loader, state } of [first, second]) {
    expect(loader.bars.slice(-2)).toEqual(buildBars(feed.past, '15m', calendar).slice(-2));
    expect(state()).toEqual(live);
  }
});

test('a wrapper that copies the symbol object gets an error instead of a stale price', async () => {
  const copying = (datafeed: Datafeed): Datafeed => ({
    ...datafeed,
    getBars: (request, signal) => datafeed.getBars({ ...request, symbol: { ...request.symbol } }, signal),
    subscribeBars: (request, handlers) =>
      datafeed.subscribeBars({ ...request, symbol: { ...request.symbol } }, handlers),
  });
  const { chart, trade } = setup(100, copying);
  const built = await chart('15m');
  expect(built.loader.bars.length).toBeGreaterThan(0);
  expect(built.state()).toEqual(stale);
  expect(built.errors.map((error) => error.message)).toEqual([
    'getBars and subscribeBars need the same SymbolInfo object to build 15m bars of "X": pass on the object you got, not a copy',
  ]);
  // An interval that the datafeed serves needs no link between the two.
  const served = await chart('1m');
  trade(at(101, 120));
  await flush();
  expect(served.last().close).toBe(120);
  expect(served.state()).toEqual(live);
});

test('a correction of an earlier small bar changes the open bar at once', async () => {
  const { chart, trade, truth } = setup(100);
  const { last, state } = await chart();
  trade(at(100));
  trade(at(101));
  trade({ ...at(94), high: 130, volume: 50 });
  expect(last()).toMatchObject({ high: 130, volume: 50 });
  expect(last()).toEqual(truth());
  expect(state()).toEqual(live);
});

test('a subscription that works only at the second try closes the gap, also when a live bar comes first', async () => {
  const { feed, chart, trade, truth } = setup(100);
  const subscribeBars = feed.subscribeBars;
  feed.subscribeBars = () => {
    throw new Error('no socket');
  };
  const { loader, last, state } = await chart();
  expect(state()).toEqual(stale);
  feed.subscribeBars = subscribeBars;
  const replies: Reply[] = [];
  feed.reply = (reply) => replies.push(reply);
  trade(at(100, 130));
  await tick(1); // subscribes and asks for the newest page
  trade(at(101, 90));
  feed.reply = ({ answer }) => answer();
  for (const { answer } of replies) {
    answer(true);
  }
  await flush();
  trade(at(101, 95));
  expect(last()).toEqual(truth());
  expect(state()).toEqual(live);
  loader.destroy();
  expect(feed.listeners.size).toBe(0);
});

test('a datafeed that ignores before reaches onError as invalid data, and no incomplete bar is shown', async () => {
  const feed = new FakeDatafeed();
  feed.info = { ...feed.info, intervals: ['1m'], hours: '24/7' };
  feed.getBars = async () => [at(1, 100), at(2, 110)]; // it has minute 0 too
  const errors: ChartError[] = [];
  const loader = new Loader(builtIntervals(feed, { '5m': '1m' }), {
    onBars: () => {},
    onState: () => {},
    onError: (error) => errors.push(error),
  });
  loader.load('X', '5m');
  await flush();
  expect(loader.bars).toEqual([]);
  expect(errors).toMatchObject([{ code: 'invalid-data', message: expect.stringContaining('newer than `before`') }]);
  loader.destroy();
});
