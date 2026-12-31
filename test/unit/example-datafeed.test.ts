// The datafeed of the examples, in TypeScript and in JavaScript. The three TypeScript copies are identical, which
// test/examples.ts checks.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
// @ts-expect-error: plain JavaScript without declarations, test/examples.ts checks its types.
import { createDatafeed as javascript } from '../../examples/plain-js/datafeed.js';
import { createDatafeed as typescript } from '../../examples/vite/src/datafeed.ts';
import type { Bar, Interval, SymbolInfo } from '../../src/types.ts';
import { binanceAnswer, FakeSocket, kline, lastSocket as socket } from '../helpers/fake-socket.ts';

const signal = new AbortController().signal;
const symbolOf = (id: string): SymbolInfo => ({ id, name: id, tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] });
const symbol = symbolOf('BTCUSDT');
const live = ['disconnect', 'reconnect'];
const requests = () =>
  socket().sent.map((data) => JSON.parse(data) as { method: string; params?: string[]; id: number });
const asked = () => requests().map(({ method, params }) => [method, ...(params ?? [])].join(' '));

/** Answers what the newest socket was sent since the last call, as Binance does, and returns its streams. */
const servers = new WeakMap<FakeSocket, { streams: Set<string>; answered: number }>();
function answer(): string[] {
  const server = servers.get(socket()) ?? { streams: new Set<string>(), answered: 0 };
  servers.set(socket(), server);
  while (server.answered < socket().sent.length) {
    socket().message(binanceAnswer(server.streams, socket().sent[server.answered++]!));
  }
  return [...server.streams];
}

describe.each([
  ['TypeScript', typescript],
  ['JavaScript', javascript as typeof typescript],
])('the example datafeed in %s', (_, createDatafeed) => {
  function setup(body: unknown = [], status = 200) {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
    const feed = createDatafeed({
      fetch: fetch as unknown as typeof globalThis.fetch,
      WebSocket: FakeSocket as unknown as typeof WebSocket,
    });
    /** What a chart does with subscribeBars. `react` runs in every handler. */
    function subscribe(id = 'BTCUSDT', interval: Interval = '1m', react = (_event: string) => {}) {
      const bars: Bar[] = [];
      const events: string[] = [];
      const on = (event: string) => () => {
        events.push(event);
        react(event);
      };
      const handlers = {
        onBar: (bar: Bar) => (bars.push(bar), react('bar')),
        onDisconnect: on('disconnect'),
        onReconnect: on('reconnect'),
      };
      return { bars, events, unsubscribe: feed.subscribeBars({ symbol: symbolOf(id), interval }, handlers) };
    }
    /** A subscription that is live. */
    function connected(id?: string, interval?: Interval) {
      const chart = subscribe(id, interval);
      if (!socket().readyState) {
        socket().open();
      }
      answer();
      expect(chart.events).toEqual(live);
      return chart;
    }
    return { feed, fetch, subscribe, connected };
  }

  beforeEach(() => {
    FakeSocket.all = [];
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('history: newest bars before `before`, strings as numbers', async () => {
    const { feed, fetch } = setup([[1000, '1.5', '2.5', '0.5', '2.0', '10', 60999]]);
    const bars = await feed.getBars({ symbol, interval: '1D', before: 5000, limit: 5000 }, signal);
    expect(fetch.mock.calls[0]).toEqual([
      'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&endTime=4999',
      { signal },
    ]);
    expect(bars).toEqual([{ time: 1000, open: 1.5, high: 2.5, low: 0.5, close: 2, volume: 10 }]);
  });

  test('history: no endTime without `before`, and an empty field stays invalid instead of becoming 0', async () => {
    const { feed, fetch } = setup([[1000, '', null, ' ', 'x', '1']]);
    const [bar] = await feed.getBars({ symbol, interval: '1m', limit: 2 }, signal);
    expect(fetch.mock.calls[0]![0]).not.toContain('endTime');
    expect([bar!.open, bar!.high, bar!.low, bar!.close]).toEqual([NaN, NaN, NaN, NaN]);
  });

  test('a failed request rejects', async () => {
    await expect(setup({}, 429).feed.getBars({ symbol, interval: '1m', limit: 1 }, signal)).rejects.toThrow('HTTP 429');
  });

  const exchangeInfo = (status: string) => ({
    symbols: [
      { status, filters: [{ filterType: 'LOT_SIZE' }, { filterType: 'PRICE_FILTER', tickSize: '0.01000000' }] },
    ],
  });

  test('a symbol: its tick size, and a halted one is rejected', async () => {
    const { feed, fetch } = setup(exchangeInfo('TRADING'));
    const intervals = ['1m', '5m', '15m', '1h', '4h', '1D', '1W'];
    expect(await feed.resolveSymbol('BTCUSDT', signal)).toEqual({ ...symbol, intervals });
    expect(fetch.mock.calls).toEqual([
      ['https://data-api.binance.vision/api/v3/exchangeInfo?symbol=BTCUSDT', { signal }],
    ]);
    await expect(setup(exchangeInfo('BREAK')).feed.resolveSymbol('BTCUSDT', signal)).rejects.toThrow('not trading');
  });

  test('one socket for all subscriptions; it opens with the first resolveSymbol, so it connects while history loads', async () => {
    const { feed, subscribe } = setup(exchangeInfo('TRADING'));
    expect(FakeSocket.all).toHaveLength(0);
    void feed.resolveSymbol('BTCUSDT', signal);
    // Before the answer.
    expect(FakeSocket.all.map(({ url }) => url)).toEqual(['wss://data-stream.binance.vision/ws']);
    await feed.resolveSymbol('ETHUSDT', signal);
    socket().open();
    expect(socket().sent).toEqual([]);
    subscribe('BTCUSDT');
    subscribe('ETHUSDT', '1D');
    expect(asked()).toEqual(['SUBSCRIBE btcusdt@kline_1m', 'SUBSCRIBE ethusdt@kline_1d']);
    expect(FakeSocket.all).toHaveLength(1);
  });

  test('without a resolveSymbol before it, subscribeBars opens the socket and asks once it is open', () => {
    const { subscribe } = setup();
    subscribe('BTCUSDT');
    subscribe('ETHUSDT');
    expect([FakeSocket.all.length, socket().sent.length]).toEqual([1, 0]);
    socket().open();
    expect(asked()).toEqual(['SUBSCRIBE btcusdt@kline_1m ethusdt@kline_1m']);
  });

  test('a change of symbol or interval sends UNSUBSCRIBE and SUBSCRIBE on the open socket', () => {
    const { connected, subscribe } = setup();
    connected().unsubscribe();
    connected('BTCUSDT', '1D').unsubscribe();
    subscribe('ETHUSDT', '1D');
    // The fifth message has to wait for the limit, see below.
    vi.advanceTimersByTime(1000);
    expect(asked()).toEqual([
      'SUBSCRIBE btcusdt@kline_1m',
      'UNSUBSCRIBE btcusdt@kline_1m',
      'SUBSCRIBE btcusdt@kline_1d',
      'UNSUBSCRIBE btcusdt@kline_1d',
      'SUBSCRIBE ethusdt@kline_1d',
    ]);
    expect(answer()).toEqual(['ethusdt@kline_1d']);
    expect(FakeSocket.all).toHaveLength(1);
  });

  test('onDisconnect at once, onReconnect only after the server has confirmed this subscription', () => {
    const { subscribe } = setup();
    const first = subscribe('BTCUSDT');
    expect(first.events).toEqual(['disconnect']);
    socket().open();
    const second = subscribe('ETHUSDT');
    expect([first.events, second.events]).toEqual([['disconnect'], ['disconnect']]);
    const [one, two] = requests();
    socket().message({ result: null, id: 99 });
    socket().message({ result: null });
    expect(first.events).toEqual(['disconnect']);
    socket().message({ result: null, id: one!.id });
    expect([first.events, second.events]).toEqual([live, ['disconnect']]);
    socket().message({ result: null, id: two!.id });
    expect([first.events, second.events]).toEqual([live, live]);
  });

  test('left and joined again before the answers: only the last request makes it live', () => {
    const { subscribe } = setup();
    const first = subscribe();
    socket().open();
    first.unsubscribe();
    const second = subscribe();
    expect(asked()).toEqual([
      'SUBSCRIBE btcusdt@kline_1m',
      'UNSUBSCRIBE btcusdt@kline_1m',
      'SUBSCRIBE btcusdt@kline_1m',
    ]);
    const [one, two, three] = requests();
    socket().message({ result: null, id: one!.id });
    socket().message({ result: null, id: two!.id });
    expect([first.events, second.events]).toEqual([['disconnect'], ['disconnect']]);
    socket().message({ result: null, id: three!.id });
    expect([first.events, second.events]).toEqual([['disconnect'], live]);
  });

  test('a kline message becomes onBar, an empty price of it stays invalid', () => {
    const { bars } = setup().connected();
    socket().message(kline());
    socket().message(kline({ c: '' }));
    expect(bars).toEqual([
      { time: 60_000, open: 1, high: 3, low: 0.5, close: 2, volume: 7 },
      { time: 60_000, open: 1, high: 3, low: 0.5, close: NaN, volume: 7 },
    ]);
  });

  test('a bar reaches only the subscriptions of its symbol and interval; two charts with the same one both get it, the first to leave does not end the other', () => {
    const { connected } = setup();
    const charts = [connected(), connected(), connected('BTCUSDT', '1M'), connected('ETHUSDT')];
    const [first, second] = charts;
    const received = () => charts.map(({ bars }) => bars.length);
    socket().message(kline());
    expect(received()).toEqual([1, 1, 0, 0]);
    // Nobody can change the bar of another chart.
    expect(first!.bars[0]).not.toBe(second!.bars[0]);
    socket().message(kline({ i: '1M' }));
    socket().message(kline({ s: 'ETHUSDT' }));
    expect(received()).toEqual([1, 1, 1, 1]);
    first!.unsubscribe();
    vi.advanceTimersByTime(1000);
    expect(answer()).toContain('btcusdt@kline_1m');
    socket().message(kline());
    expect(received()).toEqual([1, 2, 1, 1]);
    second!.unsubscribe();
    expect(answer()).toEqual(['btcusdt@kline_1M', 'ethusdt@kline_1m']);
  });

  test('a late bar of a stream that was just left reaches nobody and breaks nothing', () => {
    const { connected } = setup();
    const first = connected();
    first.unsubscribe();
    const second = connected('BTCUSDT', '1D');
    socket().message(kline());
    expect([first.bars, second.bars, second.events]).toEqual([[], [], live]);
    expect(FakeSocket.all).toHaveLength(1);
  });

  test('a user who changes the interval all the time: at most four messages in any second, and the last one gets live', () => {
    const { subscribe } = setup();
    const sentAt: number[] = [];
    let chart = subscribe();
    socket().open();
    const send = vi.spyOn(socket(), 'send').mockImplementation((data) => {
      sentAt.push(Date.now());
      socket().sent.push(data);
    });
    for (let i = 0; i < 60; i++) {
      vi.advanceTimersByTime(50);
      chart.unsubscribe();
      chart = subscribe('BTCUSDT', i % 2 ? '1m' : '1D');
      if (i % 3 === 0) {
        answer();
      }
    }
    vi.advanceTimersByTime(1000);
    expect(answer()).toContain('btcusdt@kline_1m');
    expect(chart.events).toEqual(live);
    vi.advanceTimersByTime(1000);
    expect(answer()).toEqual(['btcusdt@kline_1m']);
    expect(send.mock.calls.length).toBeGreaterThan(8);
    sentAt.forEach((time, i) => expect((sentAt[i + 4] ?? Infinity) - time).toBeGreaterThanOrEqual(1000));
  });

  test.each([
    ['is no JSON', '{'],
    ['is null', 'null'],
    ['is another event', { e: 'trade' }],
    ['is for another symbol', kline({ s: 'ETHUSDT' })],
    ['is for another interval', kline({ i: '1M' })],
    ['lists no stream', { result: [], id: 99 }],
    ['lists another stream', { result: ['ethusdt@kline_1m'], id: 99 }],
    ['is an error', { error: { code: 2, msg: 'no' }, id: 1 }],
  ])('a message that %s: not live, and reconnected', (_, data) => {
    const { bars, events } = setup().connected();
    socket().message(data);
    expect(bars).toEqual([]);
    expect(events).toEqual([...live, 'disconnect']);
    expect(socket().closed).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  test('an error in the answer to SUBSCRIBE: reconnected, and never live before', () => {
    const { events } = setup().subscribe();
    socket().open();
    socket().message({ error: { code: 2, msg: 'no' }, id: requests()[0]!.id });
    expect([events, socket().closed]).toEqual([['disconnect'], true]);
  });

  test('the answer to a ping: a subscription that is on its way may be missing, a live one may not', () => {
    const { connected, subscribe } = setup();
    connected();
    vi.advanceTimersByTime(10_000);
    const ping = requests().at(-1)!;
    expect(ping).toEqual({ method: 'LIST_SUBSCRIPTIONS', id: ping.id });
    const second = subscribe('ETHUSDT');
    answer();
    expect([second.events, socket().closed]).toEqual([live, false]);
    socket().message({ result: ['btcusdt@kline_1m'], id: 99 });
    expect([second.events, socket().closed]).toEqual([[...live, 'disconnect'], true]);
  });

  test('a SUBSCRIBE without an answer reconnects after 5 s, for example after the laptop slept; one that was ended does not', () => {
    const { connected, subscribe } = setup();
    const first = connected();
    subscribe('SOLUSDT').unsubscribe();
    vi.advanceTimersByTime(1000);
    const second = subscribe('ETHUSDT');
    vi.advanceTimersByTime(4999);
    expect([first.events, second.events, socket().closed]).toEqual([live, ['disconnect'], false]);
    vi.advanceTimersByTime(1);
    expect([first.events, second.events, socket().closed]).toEqual([[...live, 'disconnect'], ['disconnect'], true]);
    vi.advanceTimersByTime(1000);
    socket().open();
    answer();
    expect([first.events, second.events]).toEqual([[...live, ...live], live]);
    vi.advanceTimersByTime(9_999);
    expect(socket().closed).toBe(false);
  });

  test('a quiet market that answers the pings stays connected, silence does not', () => {
    const { events } = setup().connected();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(10_000);
      answer();
    }
    expect(events).toEqual(live);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(29_999);
    // Bars of one stream say nothing about the others.
    socket().message(kline());
    expect(events).toEqual(live);
    vi.advanceTimersByTime(1);
    expect(events).toEqual([...live, 'disconnect']);
    expect(FakeSocket.all[0]!.closed).toBe(true);
  });

  test('a lost socket: onDisconnect for every subscription, then all of them again on the new one, each confirmed', () => {
    const { connected, subscribe } = setup();
    const charts = [connected(), connected(), connected('ETHUSDT')];
    // Not wanted any more, so not asked for again.
    connected('SOLUSDT').unsubscribe();
    vi.advanceTimersByTime(1000);
    // Asked for, but the answer never comes.
    const waiting = subscribe('BTCUSDT', '1D');
    expect(asked().at(-1)).toBe('SUBSCRIBE btcusdt@kline_1d');
    const old = socket();
    old.onclose!();
    expect(charts.map(({ events }) => events)).toEqual(Array(3).fill([...live, 'disconnect']));
    expect(waiting.events).toEqual(['disconnect']);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    // What the old one would still deliver.
    old.message(kline());
    old.onclose?.();
    socket().open();
    expect(asked()).toEqual(['SUBSCRIBE btcusdt@kline_1m ethusdt@kline_1m btcusdt@kline_1d']);
    expect(charts.map(({ events }) => events.length)).toEqual([3, 3, 3]);
    answer();
    expect([...charts, waiting].map(({ events }) => events)).toEqual([...Array(3).fill([...live, ...live]), live]);
    expect(charts[0]!.bars).toEqual([]);
    socket().message(kline());
    expect(charts.map(({ bars }) => bars.length)).toEqual([1, 1, 0]);
    socket().message(kline({ s: 'BNBUSDT' }));
    expect(socket().closed).toBe(true);
  });

  test('one answer for two streams: one that a handler ends meanwhile is not live, also not for the next chart', () => {
    const { subscribe } = setup();
    subscribe('BTCUSDT', '1m', (event) => event === 'reconnect' && second.unsubscribe());
    const second = subscribe('ETHUSDT');
    socket().open();
    expect(asked()).toEqual(['SUBSCRIBE btcusdt@kline_1m ethusdt@kline_1m']);
    answer();
    const third = subscribe('ETHUSDT');
    expect([second.events, third.events]).toEqual([['disconnect'], ['disconnect']]);
    answer();
    expect(third.events).toEqual(live);
  });

  test('a handler that leaves its stream and joins it again: not live before the new answer', () => {
    const { subscribe } = setup();
    let again: ReturnType<typeof subscribe> | undefined;
    const first = subscribe('BTCUSDT', '1m', (event) => {
      if (event !== 'reconnect') {
        return;
      }
      first.unsubscribe();
      again = subscribe();
    });
    socket().open();
    socket().message({ result: null, id: requests()[0]!.id });
    expect(again!.events).toEqual(['disconnect']);
    answer();
    expect(again!.events).toEqual(live);
  });

  test('a handler that joins a lost stream in onDisconnect: not live before the new socket', () => {
    const { subscribe } = setup();
    let again: ReturnType<typeof subscribe> | undefined;
    let first: typeof again;
    first = subscribe('BTCUSDT', '1m', () => {
      if (first?.events.length === 3) {
        again = subscribe();
      }
    });
    socket().open();
    answer();
    socket().onclose!();
    expect(again!.events).not.toContain('reconnect');
    socket().open();
    answer();
    expect(again!.events.at(-1)).toBe('reconnect');
  });

  test('reconnect: onDisconnect once, pauses 1, 2, 4 ... 30 s, then onReconnect, and a bar starts them over', () => {
    const { events } = setup().connected();
    const lose = (seconds: number) => {
      const sockets = FakeSocket.all.length;
      socket().onclose!();
      vi.advanceTimersByTime(seconds * 1000 - 1);
      expect(FakeSocket.all).toHaveLength(sockets);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(sockets + 1);
    };
    for (const seconds of [1, 2, 4, 8, 16, 30, 30]) {
      lose(seconds);
    }
    expect(events).toEqual([...live, 'disconnect']);
    socket().open();
    answer();
    expect(events).toEqual([...live, ...live]);
    socket().message(kline());
    lose(1);
  });

  test('unsubscribe: nothing is told any more, also not by what another chart does in its handler', () => {
    const { connected, subscribe } = setup();
    const later: { unsubscribe(): void }[] = [];
    let told = 0;
    const first = subscribe('BTCUSDT', '1m', (event) => {
      if (event !== 'disconnect' || ++told < 2) {
        return;
      }
      later[0]!.unsubscribe();
      later.push(subscribe('ETHUSDT'));
    });
    const second = connected();
    later.push(second);
    socket().onclose!();
    expect(first.events).toEqual([...live, 'disconnect']);
    expect(second.events).toEqual(live);
    expect(later[1]).toMatchObject({ events: ['disconnect'] });
    // The new chart does not wait for the pause, and only one socket comes of it.
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(5000);
    expect(FakeSocket.all).toHaveLength(2);
    socket().open();
    expect(asked()).toEqual(['SUBSCRIBE btcusdt@kline_1m ethusdt@kline_1m']);
  });

  test('the socket closes 10 s after the last subscription ended or if none came, and a new chart within that time uses it again', async () => {
    const { feed, connected } = setup(exchangeInfo('TRADING'));
    await feed.resolveSymbol('BTCUSDT', signal);
    vi.advanceTimersByTime(9_999);
    expect(socket().closed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(socket().closed).toBe(true);

    const [first, second] = [connected(), connected('ETHUSDT')];
    expect(FakeSocket.all).toHaveLength(2);
    first.unsubscribe();
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(10_000);
      answer();
    }
    expect(socket().closed).toBe(false);
    second.unsubscribe();
    vi.advanceTimersByTime(9_999);
    connected().unsubscribe();
    vi.advanceTimersByTime(9_999);
    answer();
    expect([FakeSocket.all.length, socket().closed]).toEqual([2, false]);
    vi.advanceTimersByTime(1);
    expect(socket().closed).toBe(true);
    // What a browser would still dispatch on the closing socket.
    socket().message('{');
    socket().onclose?.();
    vi.advanceTimersByTime(60_000);
    expect([FakeSocket.all.length, vi.getTimerCount()]).toEqual([2, 0]);

    // Nobody came back in between.
    const last = connected();
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(10_000);
      answer();
    }
    last.unsubscribe();
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.all.map(({ closed }) => closed)).toEqual([true, true, true]);
  });

  test('the last chart leaves while the socket is closing: the next one is not live before the new socket', () => {
    const { connected, subscribe } = setup();
    const first = connected();
    socket().readyState = 2;
    first.unsubscribe();
    vi.advanceTimersByTime(10_000);
    const second = subscribe();
    expect([FakeSocket.all.length, second.events]).toEqual([2, ['disconnect']]);
    socket().open();
    answer();
    expect(second.events).toEqual(live);
  });

  test('a server that is away while no chart is left: the attempts end after 10 s, and the pauses start over', () => {
    const { subscribe } = setup();
    const attempts = (seconds: number) => {
      const before = FakeSocket.all.length;
      for (let i = 0; i < seconds; i++) {
        socket().onclose?.();
        vi.advanceTimersByTime(1000);
      }
      return FakeSocket.all.length - before;
    };
    subscribe().unsubscribe();
    // After 1, 3 and 7 s. The one after 15 s would come too late.
    expect(attempts(60)).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
    subscribe();
    expect(attempts(1)).toBe(1);
  });
});
