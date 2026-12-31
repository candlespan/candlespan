import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';

const NOW = Date.UTC(2026, 5, 1);
const DAY = 86_400_000;
const signal = new AbortController().signal;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup(configure?: (feed: FakeForeignDatafeed) => void) {
  const feed = new FakeForeignDatafeed();
  configure?.(feed);
  const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
  const symbol = await datafeed.resolveSymbol('AAPL', signal);
  const getBars = (before?: number, interval: Interval = '1m') =>
    datafeed.getBars({ symbol, interval, limit: 1000, ...(before === undefined ? {} : { before }) }, signal);
  const periods = () => feed.requests.map((r) => r.period);
  return { feed, datafeed, symbol, getBars, periods };
}

const handlers = () => ({ onBar: vi.fn(), onDisconnect: vi.fn(), onReconnect: vi.fn() });

test('waits for onReady once', async () => {
  const feed = new FakeForeignDatafeed();
  let ready!: () => void;
  feed.onReady = (callback) => {
    feed.calls.push('ready');
    ready = () => callback({ supported_resolutions: ['1'] });
  };
  const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
  const both = Promise.all([datafeed.resolveSymbol('A', signal), datafeed.resolveSymbol('B', signal)]);
  await vi.advanceTimersByTimeAsync(0);
  expect(feed.calls).toEqual(['ready']);
  ready();
  await both;
  expect(feed.calls).toEqual(['ready', 'resolve A', 'resolve B']);
});

test('a throwing onReady rejects and is called again', async () => {
  const feed = new FakeForeignDatafeed();
  const onReady = feed.onReady;
  feed.onReady = () => {
    throw new Error('not yet');
  };
  const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
  await expect(datafeed.resolveSymbol('A', signal)).rejects.toThrow('not yet');
  feed.onReady = onReady;
  await expect(datafeed.resolveSymbol('A', signal)).resolves.toMatchObject({ id: 'AAPL' });
});

test('the symbol has the hours that the feed tells, and none without a session', async () => {
  const { symbol } = await setup((feed) =>
    Object.assign(feed.symbol, { session: '0930-1600:2', session_holidays: '20261225' }),
  );
  expect(symbol.hours).toEqual({ week: { mon: ['09:30-16:00'] }, exceptions: { '2026-12-25': [] } });
  const without = await setup((feed) => Object.assign(feed.symbol, { session: undefined }));
  expect(without.symbol).not.toHaveProperty('hours');
});

test('symbol', async () => {
  const t = await setup((feed) => {
    feed.symbol = { ticker: 'NASDAQ:AAPL', name: 'AAPL', minmov: 1, pricescale: 100, timezone: 'America/New_York' };
  });
  expect(t.symbol).toMatchObject({ id: 'NASDAQ:AAPL', name: 'AAPL', tickSize: 0.01, timezone: 'America/New_York' });
});

test('no ticker', async () => {
  expect((await setup()).symbol.id).toBe('AAPL');
});

test('a symbol error rejects', async () => {
  const feed = new FakeForeignDatafeed();
  feed.resolveSymbol = (_name, _onResolve, onError) => onError('unknown_symbol');
  await expect(fromTradingViewDatafeed(feed, { builtIntervals: true }).resolveSymbol('X', signal)).rejects.toThrow(
    'unknown_symbol',
  );
});

test.each([
  ['', 'unknown reason'],
  [undefined, 'unknown reason'],
  [{ message: 'Unknown symbol' }, 'Unknown symbol'],
  [Object.create(null), 'unknown reason'],
])('a symbol error that is no text, or an empty one: %j', async (reason, message) => {
  const feed = new FakeForeignDatafeed();
  feed.resolveSymbol = (_name, _onResolve, onError) => onError(reason);
  await expect(fromTradingViewDatafeed(feed, { builtIntervals: true }).resolveSymbol('X', signal)).rejects.toThrow(
    new Error(message),
  );
});

test('passes the original symbol', async () => {
  const t = await setup();
  const original = t.feed.symbol;
  const copy = structuredClone(original);
  await t.getBars();
  t.datafeed.subscribeBars({ symbol: t.symbol, interval: '1m' }, handlers());
  expect(t.feed.requests[0]!.symbol).toBe(original);
  expect(t.feed.subscriptions[0]!.symbol).toBe(original);
  expect(original).toEqual(copy);
});

test('for a copy of the symbol the latest resolved object wins', async () => {
  const t = await setup();
  const newer = (t.feed.symbol = { ...t.feed.symbol });
  await t.datafeed.resolveSymbol('AAPL', signal);
  await t.datafeed.getBars({ symbol: { ...t.symbol }, interval: '1m', limit: 10 }, signal);
  expect(t.feed.requests[0]!.symbol).toBe(newer);
});

const served = async (supported: string[], fields: object) =>
  (await setup((feed) => Object.assign(feed.symbol, { supported_resolutions: supported }, fields))).symbol.intervals;

test('served intervals', async () => {
  expect(await served(['1', '5', 'D'], { has_intraday: true, intraday_multipliers: ['1', '5'] })).toEqual([
    '1m',
    '5m',
    '1D',
  ]);
  expect(await served(['D', '1', '1D', '7D', '5T'], { has_intraday: true, intraday_multipliers: ['1'] })).toEqual([
    '1D',
    '1m',
  ]);
});

test('without intraday multipliers every listed intraday resolution is served', async () => {
  expect(await served(['1', '15', '1S'], { has_intraday: true })).toEqual(['1m', '15m']);
  expect(await served(['1', '1S', '5S'], { has_intraday: false, has_seconds: true })).toEqual(['1s', '5s']);
  expect(await served(['1S', '2S'], { has_seconds: true, seconds_multipliers: ['2'] })).toEqual(['2s']);
});

test('daily, weekly and monthly flags', async () => {
  const all = ['D', '2D', 'W', '2W', 'M', '3M'];
  expect(await served(all, { session: '24x7' })).toEqual(['1D', '1W', '1M', '3M']); // months and weeks are built
  expect(await served(all, { has_daily: false, has_weekly_and_monthly: true })).toEqual(['1W', '1M']);
  expect(
    await served(all, { daily_multipliers: ['1', '2'], has_weekly_and_monthly: true, monthly_multipliers: ['1', '3'] }),
  ).toEqual(['1D', '2D', '1W', '1M', '3M']);
  expect(
    await served(all, { has_weekly_and_monthly: true, weekly_multipliers: ['1', '2'], monthly_multipliers: ['1'] }),
  ).toEqual(['1D', '1W', '2W', '1M', '3M']);
  expect(await served(['1'], { has_intraday: false })).toEqual([]);
});

test('falls back to config', async () => {
  const t = await setup((feed) => (feed.supported = ['1', '1D']));
  expect(t.symbol.intervals).toEqual(['1m', '1D']);
  // A datafeed that says nothing about it has nothing to offer.
  expect((await setup((feed) => (feed.onReady = (callback) => callback(undefined!)))).symbol.intervals).toEqual([]);
});

test('request', async () => {
  const t = await setup((feed) => (feed.answers = [[[bar(99_940_000)]]]));
  await t.getBars(100_000_000);
  expect(t.feed.requests[0]!.resolution).toBe('1');
  expect(t.periods()).toEqual([{ from: 40_000, to: 100_000, countBack: 1000, firstDataRequest: false }]);
});

test('latest request', async () => {
  const t = await setup((feed) => {
    feed.symbol.has_weekly_and_monthly = true;
    feed.supported = ['1', 'D', 'W', 'M'];
    feed.answers = Array.from({ length: 4 }, () => [[bar(NOW)]]);
  });
  const steps = [
    ['1m', 60_000],
    ['1D', DAY],
    ['1W', 7 * DAY],
    ['1M', 30 * DAY],
  ] as const;
  for (const [interval, step] of steps) {
    await t.getBars(undefined, interval);
    const { period } = t.feed.requests.at(-1)!;
    expect(period.firstDataRequest).toBe(true);
    expect(period.to).toBeGreaterThanOrEqual((NOW + step) / 1000);
  }
});

test('cuts extra bars', async () => {
  const t = await setup((feed) => (feed.answers = [[[bar(1000), bar(2000), bar(3000), bar(4000)]]]));
  await expect(t.getBars(3000)).resolves.toEqual([bar(1000), bar(2000)]);
});

test('does not hide bad data', async () => {
  const bad = [{ ...bar(1000), close: '12' }, { ...bar(0), time: '9999' }, null] as unknown as Bar[];
  const t = await setup((feed) => (feed.answers = [[bad], [bad]]));
  await expect(t.getBars(3000)).resolves.toEqual(bad);
  await expect(t.getBars()).resolves.toEqual(bad);
});

test('leaves out a volume that is not a finite number', async () => {
  const volumes = [5, NaN, null, '7'] as number[];
  const t = await setup((feed) => (feed.answers = [[volumes.map((volume, i) => ({ ...bar(i), volume }))]]));
  await expect(t.getBars()).resolves.toStrictEqual([{ ...bar(0), volume: 5 }, bar(1), bar(2), bar(3)]);
  const h = handlers();
  t.datafeed.subscribeBars({ symbol: t.symbol, interval: '1m' }, h);
  t.feed.subscriptions[0]!.onTick({ ...bar(9), volume: NaN });
  expect(h.onBar.mock.calls[0]![0]).toStrictEqual(bar(9));
});

test('closed of a foreign bar goes nowhere, whatever it means there: served, built and live', async () => {
  const minute = (i: number, close?: number) => bar(NOW + i * 60_000, close);
  const foreign = [true, 'yes', false].map((closed, i) => ({ ...minute(i), closed }) as Bar);
  vi.setSystemTime(NOW + 150_000);
  const t = await setup((feed) => {
    Object.assign(feed.symbol, { session: '24x7', intraday_multipliers: ['1'] });
    feed.supported = ['1', '3'];
    feed.answers = [[foreign], [foreign]];
  });
  await expect(t.getBars()).resolves.toStrictEqual([minute(0), minute(1), minute(2)]);
  await expect(t.getBars(undefined, '3m')).resolves.toStrictEqual([minute(0)]);
  const [served, built] = [handlers(), handlers()];
  t.datafeed.subscribeBars({ symbol: t.symbol, interval: '1m' }, served);
  t.datafeed.subscribeBars({ symbol: t.symbol, interval: '3m' }, built);
  for (const { onTick } of t.feed.subscriptions) {
    onTick({ ...minute(2, 11), closed: true });
  }
  expect(served.onBar.mock.calls).toStrictEqual([[minute(2, 11)]]);
  expect(built.onBar.mock.calls).toStrictEqual([[{ time: NOW, open: 10, high: 11, low: 10, close: 11 }]]);
});

test('bars win over noData', async () => {
  const t = await setup((feed) => (feed.answers = [[[bar(1000)], { noData: true }]]));
  await expect(t.getBars(3000)).resolves.toEqual([bar(1000)]);
});

const T = 1_600_000_000_000; // ms

const spans = (periods: { from: number; to: number }[]) => periods.map((p) => p.to - p.from);

test('noData', async () => {
  const t = await setup((feed) => (feed.answers = Array.from({ length: 9 }, () => [[], { noData: true }])));
  await expect(t.getBars(T)).resolves.toEqual([]);
  // 1000 minutes are short of 14 days: an empty window may be a closed market.
  expect(spans(t.periods())).toEqual([1, 4, 16, 64].map((n) => n * 60_000));
});

test('noData ends history at once for a window of 14 days or more', async () => {
  const t = await setup((feed) => {
    feed.supported = ['1D'];
    feed.answers = [[[], { noData: true }]];
  });
  await expect(t.getBars(T, '1D')).resolves.toEqual([]);
  expect(t.feed.requests).toHaveLength(1);
});

test('from is not negative and an empty window back to 0 ends history', async () => {
  const t = await setup((feed) => {
    feed.symbol.has_weekly_and_monthly = true;
    feed.supported = ['1M'];
  });
  await expect(t.getBars(undefined, '1M')).resolves.toEqual([]);
  expect(t.periods().map((p) => p.from)).toEqual([0]);
});

test('widening stops at 0', async () => {
  const t = await setup();
  await expect(t.getBars(100_000_000)).resolves.toEqual([]);
  expect(t.periods().map((p) => p.from)).toEqual([40_000, 0]);
});

test('a period before 1970 keeps its negative from', async () => {
  const t = await setup((feed) => (feed.answers = [[[bar(-200_000_000)]]]));
  await t.getBars(-100_000_000);
  expect(t.periods()[0]).toMatchObject({ from: -160_000, to: -100_000 });
});

test('from is rounded down and to is rounded up to whole seconds', async () => {
  const t = await setup((feed) => (feed.answers = [[[bar(99_960_000)]], [[bar(NOW)]]]));
  await t.getBars(100_000_500);
  vi.setSystemTime(NOW + 500);
  await t.getBars();
  const to = NOW / 1000 + 61 + 60_000; // ahead of the clock by the length of the page, because that may be slow
  expect(t.periods().map((p) => [p.from, p.to])).toEqual([
    [40_000, 100_001],
    [to - 120_121, to], // two bars more than the page has
  ]);
});

test('an answer that is not a list is passed on for the loader to report', async () => {
  const junk = { s: 'error' } as unknown as Bar[];
  const t = await setup((feed) => (feed.answers = [[junk]]));
  await expect(t.getBars(3000)).resolves.toBe(junk);
});

test('a symbol that was never resolved is an error', async () => {
  const t = await setup();
  const request = { symbol: { ...t.symbol, id: 'MSFT' }, interval: '1m' as const, limit: 1 };
  await expect(t.datafeed.getBars(request, signal)).rejects.toThrow('Unknown symbol: "MSFT"');
  expect(() => t.datafeed.subscribeBars(request, handlers())).toThrow('Unknown symbol: "MSFT"');
});

test('a ticker without a name is shown by its ticker', async () => {
  const t = await setup((feed) => (feed.symbol = { ...feed.symbol, ticker: 'NASDAQ:AAPL', name: undefined! }));
  expect(t.symbol.name).toBe('NASDAQ:AAPL');
});

test('a symbol with neither ticker nor name is an error', async () => {
  const feed = new FakeForeignDatafeed();
  feed.symbol = { ...feed.symbol, name: undefined! };
  await expect(fromTradingViewDatafeed(feed, { builtIntervals: true }).resolveSymbol('X', signal)).rejects.toThrow(
    'Symbol "X" has neither ticker nor name',
  );
});

test('every abort listener is removed', async () => {
  const controller = new AbortController();
  const added = vi.spyOn(controller.signal, 'addEventListener');
  const removed = vi.spyOn(controller.signal, 'removeEventListener');
  const t = await setup((feed) => (feed.answers = [[[bar(NOW)]], (_onResult, onError) => onError('boom')]));
  await t.datafeed.resolveSymbol('AAPL', controller.signal);
  const request = { symbol: t.symbol, interval: '1m' as const, limit: 1000 };
  await t.datafeed.getBars(request, controller.signal);
  await expect(t.datafeed.getBars(request, controller.signal)).rejects.toThrow('boom');
  expect(added).toHaveBeenCalledTimes(4);
  expect(removed.mock.calls).toEqual(added.mock.calls.map(([type, listener]) => [type, listener]));
});

test.each([
  ['nextTime wins over noData', T],
  ['nextTime in seconds', T / 1000],
])('%s', async (_name, nextTime) => {
  const t = await setup((feed) => (feed.answers = [[[], { noData: true, nextTime }], [[bar(T)]]]));
  await expect(t.getBars(T + 10 * DAY)).resolves.toEqual([bar(T)]);
  expect(t.periods()[1]).toEqual({
    from: T / 1000 + 1 - 60_000,
    to: T / 1000 + 1,
    countBack: 1000,
    firstDataRequest: false,
  });
});

test.each([
  ['1972, in milliseconds', Date.UTC(1972, 0, 3, 14), 1],
  ['1972, in seconds', Date.UTC(1972, 0, 3, 14), 1000],
  ['March 1970, in milliseconds', Date.UTC(1970, 2, 2, 14), 1],
])('the last bar of an old contract is found by its nextTime of %s', async (_name, last, unit) => {
  for (const before of [undefined, last + 100 * DAY]) {
    const t = await setup((feed) => (feed.answers = [[[], { noData: true, nextTime: last / unit }], [[bar(last)]]]));
    await expect(t.getBars(before)).resolves.toEqual([bar(last)]);
    expect(t.periods()[1]!.to).toBe(last / 1000 + 1);
  }
});

test('nextTime wins over noData where noData alone ends history', async () => {
  const t = await setup((feed) => {
    feed.supported = ['1D'];
    feed.answers = [[[], { noData: true, nextTime: T }], [[bar(T)]]];
  });
  await expect(t.getBars(T + 10 * DAY, '1D')).resolves.toEqual([bar(T)]);
});

test.each([
  ['the same nextTime', T],
  ['the same nextTime in seconds', T / 1000 + 86_400],
  ['a nextTime that is not older', T * 2],
  ['one in seconds that is not older', T / 1000 + 2 * 86_400],
  // Some datafeeds name the next opening on a closed day.
  ['one in seconds that is after now', NOW / 1000 + 3 * 86_400],
])('%s does not loop and every try goes back', async (_name, nextTime) => {
  const t = await setup((feed) => (feed.answers = Array.from({ length: 20 }, () => [[], { nextTime }])));
  await expect(t.getBars(T + DAY)).resolves.toEqual([]);
  const periods = t.periods();
  expect(periods).toHaveLength(9);
  for (let i = 1; i < periods.length; i++) {
    expect(periods[i]!.from).toBeLessThan(periods[i - 1]!.from);
    expect(periods[i]!.to).toBeLessThanOrEqual(periods[i - 1]!.to);
  }
});

test('silent gap', async () => {
  const t = await setup();
  await expect(t.getBars(T)).resolves.toEqual([]);
  expect(spans(t.periods())).toEqual([1, 4, 16, 64, 128, 256, 512, 1024, 2048].map((n) => n * 60_000));
  expect(new Set(t.periods().map((p) => p.to))).toEqual(new Set([T / 1000]));
});

test('every request for the newest page is marked as the first one, also after an empty answer', async () => {
  const t = await setup((feed) => (feed.answers = [[[]], [[bar(NOW)]], [[]], [[bar(T - 60_000)]]]));
  await t.getBars();
  await t.getBars(T);
  expect(t.periods().map((p) => p.firstDataRequest)).toEqual([true, true, false, false]);
});

test('only bars at or after before asks again', async () => {
  const t = await setup((feed) => (feed.answers = [[[bar(T + 5000)]], [[bar(T - 1000), bar(T + 5000)]]]));
  await expect(t.getBars(T)).resolves.toEqual([bar(T - 1000)]);
  expect(t.periods()[1]!.from).toBeLessThan(t.periods()[0]!.from);
});

test('error', async () => {
  const t = await setup((feed) => (feed.answers = [(_onResult, onError) => onError('boom')]));
  await expect(t.getBars()).rejects.toThrow(new Error('boom'));
});

test('a thrown error rejects', async () => {
  const t = await setup((feed) => {
    feed.answers = [
      () => {
        throw new Error('crash');
      },
    ];
  });
  await expect(t.getBars()).rejects.toThrow('crash');
});

test('only the first callback counts, sync or late', async () => {
  const t = await setup((feed) => {
    feed.answers = [
      (onResult, onError) => {
        setTimeout(() => {
          onResult([bar(1)]);
          onResult([bar(2)]);
          onError('late');
        }, 1000);
      },
    ];
  });
  const bars = t.getBars();
  await vi.advanceTimersByTimeAsync(1000);
  await expect(bars).resolves.toEqual([bar(1)]);
});

test('aborted', async () => {
  const controller = new AbortController();
  let answer!: () => void;
  const t = await setup((feed) => (feed.answers = [(onResult) => (answer = () => onResult([], { nextTime: 1000 }))]));
  const request = { symbol: t.symbol, interval: '1m' as const, limit: 1000 };
  const open = t.datafeed.getBars(request, controller.signal); // never answered in time
  controller.abort();
  await expect(open).rejects.toThrow('aborted');
  answer();
  await vi.advanceTimersByTimeAsync(0);
  const calls = [...t.feed.calls];
  await expect(t.datafeed.getBars(request, controller.signal)).rejects.toThrow('aborted');
  await expect(t.datafeed.resolveSymbol('B', controller.signal)).rejects.toThrow('aborted');
  expect(t.feed.calls).toEqual(calls);
  expect(t.feed.requests).toHaveLength(1);
});

test('live', async () => {
  const t = await setup();
  const h = handlers();
  const order: string[] = [];
  h.onDisconnect.mockImplementation(() => order.push('disconnect'));
  h.onReconnect.mockImplementation(() => order.push('reconnect'));
  const unsubscribe = t.datafeed.subscribeBars({ symbol: t.symbol, interval: '1h' }, h);
  const sub = t.feed.subscriptions[0]!;
  expect(sub.resolution).toBe('60');
  sub.onTick(bar(1));
  sub.onReset();
  expect(h.onBar.mock.calls).toEqual([[bar(1)]]);
  expect(order).toEqual(['disconnect', 'reconnect']);
  unsubscribe();
  unsubscribe();
  expect(t.feed.unsubscribed).toEqual([sub.id]);
  sub.onTick(bar(2));
  sub.onReset();
  expect(h.onBar).toHaveBeenCalledTimes(1);
  expect(order).toHaveLength(2);
});

test('every subscription has its own id, also across adapters', async () => {
  const a = await setup();
  const b = fromTradingViewDatafeed(a.feed);
  await b.resolveSymbol('AAPL', signal);
  const request = { symbol: a.symbol, interval: '1m' as const };
  a.datafeed.subscribeBars(request, handlers());
  a.datafeed.subscribeBars(request, handlers());
  b.subscribeBars(request, handlers());
  expect(new Set(a.feed.subscriptions.map((s) => s.id)).size).toBe(3);
});

test('a throwing subscribeBars forwards nothing afterwards', async () => {
  const t = await setup();
  const h = handlers();
  let tick!: () => void;
  t.feed.subscribeBars = (_symbol, _resolution, onTick) => {
    tick = () => onTick(bar(1));
    throw new Error('no socket');
  };
  expect(() => t.datafeed.subscribeBars({ symbol: t.symbol, interval: '1m' }, h)).toThrow('no socket');
  tick();
  expect(h.onBar).not.toHaveBeenCalled();
});

test.each([false, true])('a throwing subscribeBars is unsubscribed, also when that throws: %s', async (throws) => {
  const t = await setup();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let id = '';
  t.feed.subscribeBars = (_symbol, _resolution, _onTick, listenerId) => {
    id = listenerId;
    throw new Error('no socket');
  };
  const unsubscribed: string[] = [];
  t.feed.unsubscribeBars = (listenerId) => {
    unsubscribed.push(listenerId);
    if (throws) {
      throw new Error('unknown listener');
    }
  };
  expect(() => t.datafeed.subscribeBars({ symbol: t.symbol, interval: '1m' }, handlers())).toThrow('no socket');
  expect(unsubscribed).toEqual([id]);
  expect(warn).toHaveBeenCalledTimes(throws ? 1 : 0);
  warn.mockRestore();
});
