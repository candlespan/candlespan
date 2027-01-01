import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createBinanceDatafeed } from '../../examples/binance.ts';
import type { Bar, SymbolInfo } from '../../src/types.ts';
import { FakeSocket, kline, lastSocket as socket } from '../helpers/fake-socket.ts';

function setup(body: unknown = [], status = 200) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  const feed = createBinanceDatafeed({
    fetch: fetch as unknown as typeof globalThis.fetch,
    WebSocket: FakeSocket as unknown as typeof WebSocket,
  });
  return { feed, fetch };
}

const signal = new AbortController().signal;
const symbol: SymbolInfo = { id: 'BTCUSDT', name: 'BTCUSDT', tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] };
const row = [1000, '1.5', '2.5', '0.5', '2.0', '10.25', 60999, '0', 1, '0', '0', '0'];
const exchangeInfo = (status = 'TRADING') => ({
  symbols: [
    {
      symbol: 'BTCUSDT',
      status,
      filters: [{ filterType: 'LOT_SIZE' }, { filterType: 'PRICE_FILTER', tickSize: '0.01000000' }],
    },
  ],
});

describe('history', () => {
  test('asks for the newest bars before `before` and turns strings into numbers', async () => {
    const { feed, fetch } = setup([row]);
    const bars = await feed.getBars({ symbol, interval: '1D', before: 5000, limit: 1000 }, signal);
    expect(fetch.mock.calls[0]).toEqual([
      'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&endTime=4999',
      { signal },
    ]);
    expect(bars).toEqual([{ time: 1000, open: 1.5, high: 2.5, low: 0.5, close: 2, volume: 10.25 }]);
  });

  test.each([
    ['1m', '1m'],
    ['1M', '1M'],
    ['4h', '4h'],
    ['3D', '3d'],
    ['1W', '1w'],
  ] as const)('writes %s as %s and sends no endTime without `before`', async (interval, code) => {
    const { feed, fetch } = setup([]);
    expect(await feed.getBars({ symbol, interval, limit: 5000 }, signal)).toEqual([]);
    expect(fetch.mock.calls[0]![0]).toContain(`&interval=${code}&limit=1000`);
    expect(fetch.mock.calls[0]![0]).not.toContain('endTime');
  });

  test('a field that is not a number stays invalid instead of becoming 0', async () => {
    const { feed } = setup([[1000, '', null, '0.5', 'x', '1']]);
    const [bar] = await feed.getBars({ symbol, interval: '1m', limit: 1 }, signal);
    expect([bar!.open, bar!.high, bar!.close]).toEqual([NaN, NaN, NaN]);
  });

  test.each([429, 418])('HTTP %i rejects with a rate limit message', async (status) => {
    const { feed } = setup({}, status);
    await expect(feed.getBars({ symbol, interval: '1m', limit: 1 }, signal)).rejects.toThrow(
      `rate limit (HTTP ${status})`,
    );
  });

  test('another failure and a body that is no list reject', async () => {
    const request = { symbol, interval: '1m', limit: 1 } as const;
    await expect(setup({}, 500).feed.getBars(request, signal)).rejects.toThrow('HTTP 500');
    await expect(setup({ msg: 'no' }).feed.getBars(request, signal)).rejects.toThrow('not a list');
  });
});

describe('symbol', () => {
  test('tickSize comes from the PRICE_FILTER', async () => {
    const { feed, fetch } = setup(exchangeInfo());
    const info = await feed.resolveSymbol('btcusdt', signal);
    expect(fetch.mock.calls[0]![0]).toBe('https://data-api.binance.vision/api/v3/exchangeInfo?symbol=BTCUSDT');
    expect(info).toMatchObject({ id: 'BTCUSDT', name: 'BTCUSDT', tickSize: 0.01, timezone: 'UTC' });
    expect(info.intervals).toEqual(expect.arrayContaining(['1s', '1m', '1h', '1D', '3D', '1W', '1M']));
  });

  test('HTTP 400 rejects with Unknown symbol', async () => {
    const { feed } = setup({ code: -1121, msg: 'Invalid symbol.' }, 400);
    await expect(feed.resolveSymbol('NOPE', signal)).rejects.toThrow('Unknown symbol');
  });

  // Binance sends no CORS header with HTTP 400: a page only sees that the request failed.
  const browser = (list: unknown) =>
    vi.fn(async (url: string) => {
      if (url.includes('ticker/price') && list) {
        return new Response(JSON.stringify(list));
      }
      throw new TypeError('Failed to fetch');
    });
  const resolve = (fetch: ReturnType<typeof browser>) =>
    createBinanceDatafeed({
      fetch: fetch as unknown as typeof globalThis.fetch,
      WebSocket: FakeSocket as unknown as typeof WebSocket,
    }).resolveSymbol('NOPE', signal);

  test('a refusal the browser hides is Unknown symbol when the price list lacks it', async () => {
    await expect(resolve(browser([{ symbol: 'BTCUSDT' }]))).rejects.toThrow('Unknown symbol "NOPE"');
  });

  test.each([
    ['the symbol exists', [{ symbol: 'NOPE' }]],
    ['the network is down', null],
  ])('it stays a connection error when %s', async (_, list) => {
    await expect(resolve(browser(list))).rejects.toThrow('Cannot read Binance');
  });

  test('a symbol that is not trading is rejected: its last price would look live', async () => {
    await expect(setup(exchangeInfo('BREAK')).feed.resolveSymbol('BTCUSDT', signal)).rejects.toThrow('not trading');
  });
});

function subscribe() {
  const bars: Bar[] = [];
  const events: string[] = [];
  const unsubscribe = setup().feed.subscribeBars(
    { symbol, interval: '1m' },
    {
      onBar: (bar) => bars.push(bar),
      onDisconnect: () => events.push('disconnect'),
      onReconnect: () => events.push('reconnect'),
    },
  );
  return { bars, events, unsubscribe };
}

const connected = ['disconnect', 'reconnect'];

describe('live', () => {
  beforeEach(() => {
    FakeSocket.all = [];
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('is not live until the socket opens, however long that takes', () => {
    const { events } = subscribe();
    expect(events).toEqual(['disconnect']);
    socket().open();
    expect(events).toEqual(connected);
  });

  // The function to unsubscribe exists only once subscribeBars has returned, so this is what a caller does that gives
  // up inside the first onDisconnect.
  test('unsubscribing right after the first onDisconnect leaves no socket behind', () => {
    const { events, unsubscribe } = subscribe();
    unsubscribe();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all.map((each) => [each.closed, each.onopen, each.onclose])).toEqual([[true, null, null]]);
    expect(events).toEqual(['disconnect']);
  });

  test('a kline message becomes onBar', () => {
    const { bars, events } = subscribe();
    expect(socket().url).toBe('wss://data-stream.binance.vision/ws/btcusdt@kline_1m');
    socket().open();
    socket().message(kline());
    expect(bars).toEqual([{ time: 60_000, open: 1, high: 3, low: 0.5, close: 2, volume: 7 }]);
    expect(events).toEqual(connected);
  });

  test.each([
    ['no JSON', '{'],
    ['another event', { e: 'trade' }],
    ['an empty price', kline({ c: '' })],
    ['a time that is no number', kline({ t: '60000' })],
    ['another symbol', kline({ s: 'ETHUSDT' })],
    ['another interval', kline({ i: '1M' })],
  ])('a message with %s is no bar and marks the chart as not live', (_, data) => {
    const { bars, events } = subscribe();
    socket().open();
    socket().message(data);
    expect(bars).toEqual([]);
    expect(events).toEqual([...connected, 'disconnect']);
    expect(socket().closed).toBe(true);
    expect(console.warn).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  test('reconnect: close, then onDisconnect once, delays 1, 2, 4 ... 30 s, then onReconnect', () => {
    const { events } = subscribe();
    socket().open();
    for (const seconds of [1, 2, 4, 8, 16, 30, 30]) {
      const count = FakeSocket.all.length;
      socket().onclose!();
      vi.advanceTimersByTime(seconds * 1000 - 1);
      expect(FakeSocket.all).toHaveLength(count);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(count + 1);
    }
    expect(events).toEqual([...connected, 'disconnect']);
    socket().open();
    expect(events).toEqual([...connected, ...connected]);
    // A bar proves the connection, so the delays start over.
    socket().message(kline());
    socket().onclose!();
    const count = FakeSocket.all.length;
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(count + 1);
  });

  test('a socket that stops answering is replaced, also without a close event', () => {
    const { events } = subscribe();
    socket().open();
    vi.advanceTimersByTime(10_000);
    expect(socket().sent).toEqual(['{"method":"LIST_SUBSCRIPTIONS","id":1}']);
    // A quiet market: only the replies arrive.
    for (let i = 0; i < 10; i++) {
      socket().message({ result: ['btcusdt@kline_1m'], id: 1 });
      vi.advanceTimersByTime(10_000);
    }
    expect(events).toEqual(connected);
    vi.advanceTimersByTime(20_000);
    expect(events).toEqual([...connected, 'disconnect']);
    expect(FakeSocket.all[0]!.closed).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  test('a socket that never opens is replaced', () => {
    const { events } = subscribe();
    vi.advanceTimersByTime(31_000);
    expect(events).toEqual(['disconnect']);
    expect(FakeSocket.all).toHaveLength(2);
  });

  test('unsubscribe closes the socket: no further onDisconnect, no reconnect, no late bar', () => {
    const { bars, events, unsubscribe } = subscribe();
    const first = socket();
    unsubscribe();
    expect(first.closed).toBe(true);
    // What a browser would still dispatch on the closing socket.
    first.message(kline());
    first.onclose?.();
    vi.advanceTimersByTime(60_000);
    expect([bars, events, FakeSocket.all.length]).toEqual([[], ['disconnect'], 1]);
  });

  test('unsubscribe while waiting to reconnect', () => {
    const { unsubscribe } = subscribe();
    socket().onclose!();
    unsubscribe();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
