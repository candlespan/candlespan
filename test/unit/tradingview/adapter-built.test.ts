import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { ForeignSymbol } from '../../../src/tradingview.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';
import { flush } from '../../helpers/loader-setup.ts';

const TEN = Date.UTC(2026, 0, 7, 10); // a Wednesday
const at = (minute: number, close = 10) => bar(TEN + minute * 60_000, close);
const signal = new AbortController().signal;

beforeEach(() => {
  vi.useFakeTimers({ now: TEN });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(supported: string[], fields: Partial<ForeignSymbol>) {
  const feed = new FakeForeignDatafeed();
  feed.supported = supported;
  Object.assign(feed.symbol, { session: '24x7', intraday_multipliers: ['1'] }, fields);
  const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
  const resolve = (name = 'AAPL') => datafeed.resolveSymbol(name, signal);
  return { feed, datafeed, resolve };
}

const offered = async (supported: string[], fields: Partial<ForeignSymbol> = {}) =>
  (await setup(supported, fields).resolve()).intervals;

test('builds nothing by default: only what the datafeed serves is offered, and the console names the rest once', async () => {
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { feed } = setup(['1', '15', 'D', 'W'], {});
  const datafeed = fromTradingViewDatafeed(feed);
  for (let i = 0; i < 2; i++) {
    expect((await datafeed.resolveSymbol('AAPL', signal)).intervals).toEqual(['1m', '1D']);
  }
  expect(log.mock.calls).toEqual([
    [expect.stringMatching(/lists 15m, 1W and does not serve them.*"builtIntervals: true"/)],
  ]);
  log.mockRestore();
});

test.each([false, true])(
  'the console names once what nothing can build either, builtIntervals: %s',
  async (builtIntervals) => {
    const { feed } = setup(['60', '240', '240', 'D', '3D', 'odd'], {
      session: '0915-1530',
      timezone: 'Asia/Kolkata',
      intraday_multipliers: ['60'],
    });
    const datafeed = fromTradingViewDatafeed(feed, { builtIntervals });
    for (let i = 0; i < 2; i++) {
      expect((await datafeed.resolveSymbol('AAPL', signal)).intervals).toEqual(['1h', '1D']);
    }
    expect(vi.mocked(console.warn).mock.calls).toEqual([
      [
        'candlespan: "AAPL" lists 4h, 3D and does not serve them. They are not offered, and cannot be built from the bars it serves',
      ],
    ]);
  },
);

test('offers built intervals and asks the datafeed for the smaller bars', async () => {
  const t = setup(['1', '15', '60', 'D', 'W'], {});
  const symbol = await t.resolve();
  vi.setSystemTime(at(2).time);
  expect(symbol.intervals).toEqual(['1m', '15m', '1h', '1D', '1W']);
  t.feed.answers = [[[at(0, 5), at(1), at(2)]]];
  const bars = await t.datafeed.getBars({ symbol, interval: '15m', limit: 1000 }, signal);
  expect(bars).toEqual([{ time: TEN, open: 5, high: 10, low: 5, close: 10 }]);
  expect(t.feed.requests.map((r) => [r.resolution, r.period.countBack])).toEqual([['1', 5000]]);

  const onBar = vi.fn<(bar: Bar) => void>();
  t.datafeed.subscribeBars({ symbol, interval: '15m' }, { onBar, onDisconnect: vi.fn(), onReconnect: vi.fn() });
  expect(t.feed.subscriptions[0]!.resolution).toBe('1');
  t.feed.subscriptions[0]!.onTick(at(2, 20));
  expect(onBar.mock.calls).toEqual([[{ time: TEN, open: 5, high: 20, low: 5, close: 20 }]]);
});

test('intervals keep the order of the datafeed and only listed ones are offered', async () => {
  expect(await offered(['W', '60', '1', '7', 'D', '3D', '5'])).toEqual(['1W', '1h', '1m', '7m', '1D', '5m']);
  expect(await offered(['M', '2W', '12M'])).toEqual(['1M', '12M']);
});

test('a served interval does not have to be listed to be built from', async () => {
  expect(await offered(['15', 'W'])).toEqual(['15m', '1W']);
  expect(await offered(['15S', '30S'], { has_seconds: true, seconds_multipliers: ['1', '15'] })).toEqual([
    '15s',
    '30s',
  ]);
  expect(await offered(['30S'], { has_seconds: true, seconds_multipliers: ['10'] })).toEqual(['30s']);
  expect(await offered(['15', 'W'], { has_intraday: false, has_daily: false })).toEqual([]);
});

test('hour bars are not used when a session starts between two hours', async () => {
  const nine30 = { session: '0930-1600', supported_resolutions: ['60', '120', '240'] };
  expect(await offered([], { ...nine30, intraday_multipliers: ['60'] })).toEqual(['1h']);
  expect(await offered([], { ...nine30, intraday_multipliers: ['60'], session: '0900-1600' })).toEqual([
    '1h',
    '2h',
    '4h',
  ]);

  const t = setup([], { ...nine30, intraday_multipliers: ['1', '5', '15', '30', '60'] });
  const symbol = await t.resolve();
  expect(symbol.intervals).toEqual(['1h', '2h', '4h']);
  t.feed.answers = [[[at(-30), at(0)]]];
  await t.datafeed.getBars({ symbol, interval: '4h', limit: 1000 }, signal);
  expect(t.feed.requests[0]!.resolution).toBe('30');
});

test.each([undefined, '0930-1600#20240108/1000-1600'])('an unreadable session: %s', async (session) => {
  const t = setup(['1', '15', '60', 'D', 'W', 'M'], { session: session! });
  expect((await t.resolve()).intervals).toEqual(['1m', '1D', '1W', '1M']);
  await t.resolve();
  expect(console.warn).toHaveBeenCalledTimes(1);
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('AAPL'));
  t.feed.symbol = { ...t.feed.symbol, name: 'MSFT' };
  await t.resolve();
  expect(console.warn).toHaveBeenCalledTimes(2);
});

test('an unreadable session that no interval needs is not reported', async () => {
  expect(await offered(['1', 'D', 'M'], { session: 'abc' })).toEqual(['1m', '1D', '1M']);
  expect(console.warn).not.toHaveBeenCalled();
});

test('a correction is used', async () => {
  const t = setup(['60'], { session: '0930-1600', corrections: '1015-1300:20260107' });
  const symbol = await t.resolve();
  t.feed.answers = [[[at(10), at(15), at(74), at(75)]]];
  const bars = await t.datafeed.getBars({ symbol, interval: '1h', limit: 1000 }, signal);
  expect(bars.map((b) => b.time)).toEqual([at(15).time, at(75).time]);
});

/** Loads the open bar and subscribes, like a chart. */
async function chart(t: ReturnType<typeof setup>, interval: Interval = '15m') {
  const symbol = await t.resolve();
  const load = (page: Bar[]) => {
    t.feed.answers = [[page]];
    return t.datafeed.getBars({ symbol, interval, limit: 1000 }, signal);
  };
  await load([at(0), at(1)]);
  const calls: (string | number)[] = [];
  const unsubscribe = t.datafeed.subscribeBars(
    { symbol, interval },
    {
      onBar: (b) => void calls.push(b.high),
      onDisconnect: () => void calls.push('disconnect'),
      onReconnect: () => void calls.push('reconnect'),
    },
  );
  return { load, calls, unsubscribe, source: t.feed.subscriptions.at(-1)! };
}

test('a chart keeps its live state and its sessions when another one resolves the symbol again', async () => {
  const t = setup(['15'], {});
  const a = await chart(t);
  t.feed.symbol = { ...t.feed.symbol, session: '0905-1600' };
  const b = await chart(t);
  a.source.onReset();
  expect((await a.load([at(0), at(1, 30)])).map((x) => x.time)).toEqual([TEN]);
  a.source.onTick(at(1, 30));
  b.source.onTick(at(1, 11));
  expect(a.calls).toEqual(['disconnect', 'reconnect', 30]);
  expect(b.calls).toEqual([11]);
  expect((await b.load([at(0), at(5)])).map((x) => x.time)).toEqual([at(5).time]);
});

test('a rejected subscribeBars disconnects, and unsubscribe reaches the datafeed once', async () => {
  const t = setup(['15'], {});
  const subscribeBars = t.feed.subscribeBars;
  t.feed.subscribeBars = async function (this: FakeForeignDatafeed, ...args: Parameters<typeof subscribeBars>) {
    subscribeBars.apply(this, args);
    throw new Error('no socket');
  };
  const a = await chart(t);
  await flush();
  a.source.onTick(at(1));
  expect(a.calls).toEqual(['disconnect']);
  a.unsubscribe();
  a.unsubscribe();
  expect(t.feed.unsubscribed).toEqual([a.source.id]);
});
