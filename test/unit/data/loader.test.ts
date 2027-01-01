import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import type { SymbolInfo } from '../../../src/types.ts';
import { deferred, flush, live, loaded, range, setup, stale, tick } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('loads in order', async () => {
  const t = await loaded([bar(1), bar(2)]);
  expect(t.feed.calls).toEqual(['resolve AAPL', 'bars latest', 'subscribe']);
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
  expect(t.times()).toEqual([1, 2]);
  expect(t.loader.symbol).toEqual(t.feed.info);
});

test('the newest page is asked for without `before`, not with an undefined one', async () => {
  const t = setup([bar(1)]);
  const getBars = vi.spyOn(t.feed, 'getBars');
  t.loader.load('AAPL', '1m');
  await flush();
  expect(getBars.mock.calls[0]![0]).toStrictEqual({ symbol: t.feed.info, interval: '1m', limit: 1000 });
});

test('the symbol is a copy that nobody can change, and the datafeed gets its own object back', async () => {
  const t = setup();
  const info = Object.create(t.feed.info) as SymbolInfo; // as an instance of a class with getters
  const asked: SymbolInfo[] = [];
  vi.spyOn(t.feed, 'resolveSymbol').mockResolvedValue(info);
  vi.spyOn(t.feed, 'getBars').mockImplementation(
    async (request) => (asked.push((request as { symbol: SymbolInfo }).symbol), [bar(1)]),
  );
  vi.spyOn(t.feed, 'subscribeBars').mockImplementation(
    (request) => (asked.push((request as { symbol: SymbolInfo }).symbol), () => {}),
  );
  t.loader.load('AAPL', '1m');
  await flush();
  const symbol = t.loader.symbol!;
  expect(symbol).toEqual(t.feed.info);
  expect([symbol, symbol.intervals].every(Object.isFrozen)).toBe(true);
  expect(t.loader.symbol).toBe(symbol);
  expect(asked).toHaveLength(2);
  for (const each of asked) {
    expect(each).toBe(info);
  }
  expect(Object.isFrozen(t.feed.info.intervals)).toBe(false);
});

test('first live bar in the same period', async () => {
  const t = await loaded([bar(1), bar(2)]);
  t.feed.emit(bar(2, 9));
  await flush();
  expect(t.loader.bars).toEqual([bar(1), bar(2, 9)]);
  expect(t.count('bars latest')).toBe(1);
});

test('first live bar in a newer period', async () => {
  const t = await loaded([bar(1), bar(2)], [bar(1), bar(2, 7), bar(3), bar(4)]);
  t.feed.emit(bar(4));
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.times()).toEqual([1, 2]);
  await flush();
  expect(t.count('bars latest')).toBe(2);
  expect(t.loader.bars).toEqual([bar(1), bar(2, 7), bar(3), bar(4)]);
  expect(t.states.at(-1)).toEqual(live);
  // Nothing can be missing any more.
  t.feed.emit(bar(5));
  expect(t.times()).toEqual([1, 2, 3, 4, 5]);
  expect(t.states.at(-1)).toEqual(live);
});

test('later new bars append directly', async () => {
  const t = await loaded([bar(1), bar(2)]);
  t.feed.emit(bar(2));
  const calls = t.feed.calls.length;
  t.feed.emit(bar(3));
  t.feed.emit(bar(4));
  await flush();
  expect(t.feed.calls.length).toBe(calls);
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.onBars).toHaveBeenLastCalledWith(1, 2);
});

test('older page', async () => {
  const page = deferred();
  const t = await loaded([bar(1), bar(2)], page.promise);
  t.loader.needOlder();
  t.loader.needOlder();
  expect(t.count('bars before 1')).toBe(1);
  page.resolve([bar(-1), bar(0)]);
  await flush();
  expect(t.times()).toEqual([-1, 0, 1, 2]);
  expect(t.onBars).toHaveBeenLastCalledWith(0);
});

test('empty page ends history', async () => {
  const t = await loaded([bar(1)], []);
  t.loader.needOlder();
  await flush();
  const calls = t.feed.calls.length;
  t.loader.needOlder();
  expect(t.feed.calls.length).toBe(calls);
});

test('an older page is cut to bars before the request', async () => {
  const t = await loaded([bar(5), bar(6)], [bar(4), bar(5, 99), bar(6, 99)], [bar(4, 99)]);
  t.loader.needOlder();
  await flush();
  expect(t.loader.bars).toEqual([bar(4), bar(5), bar(6)]);
  t.loader.needOlder(); // this page has only the bar at `before`, nothing older is left
  await flush();
  t.loader.needOlder();
  expect(t.loader.bars).toEqual([bar(4), bar(5), bar(6)]);
  expect(t.count('bars before 4')).toBe(1);
  expect([t.loader.complete, t.errors]).toEqual([true, []]);
});

test('a page with only newer bars is reported, and is not the end of the history', async () => {
  const t = await loaded(range(701, 1000), range(701, 1000), range(401, 700)); // a datafeed that ignored `before` once
  t.feed.emit(bar(1000));
  t.loader.needOlder();
  await flush();
  expect(t.errors.map(({ code }) => code)).toEqual(['invalid-data']);
  expect(t.loader.complete).toBe(false);
  await tick(1);
  expect(t.times()).toEqual(range(401, 1000).map(({ time }) => time));
});

test('failed page retries', async () => {
  const e = new Error('down');
  const t = await loaded(e, e, e, [bar(1)]);
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'down' });
  for (const [delay, requests] of [
    [1, 2],
    [2, 3],
    [4, 4],
  ] as const) {
    await vi.advanceTimersByTimeAsync(delay * 1000 - 1);
    expect(t.count('bars latest')).toBe(requests - 1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.count('bars latest')).toBe(requests);
  }
  expect(t.errors.map((error) => error.code)).toEqual(['datafeed', 'datafeed', 'datafeed']);
  expect(t.states).toEqual([{ kind: 'loading' }, { kind: 'failed', message: 'down' }, live]);
});

test('retry() on a failed first page tries at once and restarts the delays', async () => {
  const e = new Error('down');
  const t = await loaded(e, e, e);
  await tick(1);
  t.loader.retry();
  await flush();
  expect(t.count('bars latest')).toBe(3);
  await tick(1);
  expect(t.count('bars latest')).toBe(4);
});

test('retry() leaves a chart that shows bars alone', async () => {
  const t = await loaded([bar(1)]);
  t.loader.retry();
  await flush();
  expect(t.count('resolve AAPL')).toBe(1);
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
});

test('the wait for an older page starts at 1 s again after a page that came', async () => {
  const e = new Error('down');
  const t = await loaded([bar(5)], e, [bar(4)], e, [bar(3)]);
  t.feed.emit(bar(5));
  for (const oldest of [4, 3]) {
    t.loader.needOlder();
    await flush();
    await tick(1);
    expect(t.times()[0]).toBe(oldest);
  }
});

test('retry delay stops growing at 30 s', async () => {
  const t = await loaded(...Array.from({ length: 8 }, () => new Error('down')));
  let requests = 1;
  for (const delay of [1, 2, 4, 8, 16, 30, 30]) {
    await vi.advanceTimersByTimeAsync(delay * 1000 - 1);
    expect(t.count('bars latest')).toBe(requests);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.count('bars latest')).toBe(++requests);
  }
});

test('a synchronous throw counts as a rejection', async () => {
  const t = setup([bar(1)]);
  vi.spyOn(t.feed, 'getBars').mockImplementationOnce(() => {
    throw new Error('boom');
  });
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'boom' });
  await tick(1);
  expect(t.times()).toEqual([1]);
});

test('a resolveSymbol that throws at once is reported only after load() returned', async () => {
  const t = setup();
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementation(() => {
    throw new Error('boom');
  });
  t.loader.load('AAPL', '1m');
  expect(t.errors).toEqual([]); // createChart has not returned yet
  await flush();
  expect(t.errors.map((error) => error.message)).toEqual(['boom']);
  t.loader.load('AAPL', '1m');
  t.loader.destroy();
  await flush();
  expect(t.errors).toHaveLength(1);
});

test.each([0, -1, NaN, Infinity, '0.01'])('rejects tickSize %s', async (tickSize) => {
  const t = setup();
  t.feed.info.tickSize = tickSize as number;
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states.at(-1)!.kind).toBe('failed');
  expect(t.errors[0]).toMatchObject({
    code: 'invalid-data',
    message: `tickSize must be a number above 0, got ${typeof tickSize} ${tickSize}`,
  });
  expect(t.feed.calls).toEqual(['resolve AAPL']);
  expect(vi.getTimerCount()).toBe(0);
});

test.each<unknown>([undefined, null, 'AAPL', { ...new FakeDatafeed().info, intervals: '1m' }])(
  'rejects symbol info %j',
  async (info) => {
    const t = setup();
    vi.spyOn(t.feed, 'resolveSymbol').mockResolvedValue(info as SymbolInfo);
    t.loader.load('AAPL', '1m');
    await flush();
    expect(t.states.at(-1)!.kind).toBe('failed');
    expect(t.errors[0]!.code).toBe('invalid-data');
  },
);

// JSON may have the number of a symbol, as on the Hong Kong exchange. The legend cannot write that.
test.each([700, null, undefined])('rejects the name %s, and says so', async (name) => {
  const t = setup();
  t.feed.info.name = name as unknown as string;
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'The data could not be read' });
  expect(t.errors[0]).toMatchObject({ code: 'invalid-data', message: `name must be a string, got ${typeof name}` });
  expect(t.feed.calls).toEqual(['resolve AAPL']);
});

// The lines of a trader are matched with it, and one of another type matches none of them.
test.each([
  [265598, 'number 265598'],
  [undefined, 'undefined undefined'],
  ['', 'string '],
])('rejects the id %j, and says so', async (id, got) => {
  const t = setup();
  t.feed.info.id = id as unknown as string;
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'The data could not be read' });
  expect(t.errors[0]).toMatchObject({
    code: 'invalid-data',
    message: `id must be a string that is not empty, got ${got}`,
  });
  expect(t.feed.calls).toEqual(['resolve AAPL']);
});

test.each(['Mars/Olympus', '', undefined])('rejects timezone %s', async (timezone) => {
  const t = setup();
  t.feed.info.timezone = timezone as string;
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states.at(-1)!.kind).toBe('failed');
  expect(t.errors[0]!.code).toBe('invalid-data');
  expect(t.feed.calls).toEqual(['resolve AAPL']);
});

test('unavailable interval', async () => {
  const t = setup();
  t.loader.load('AAPL', '5m');
  await flush();
  expect(t.errors[0]).toMatchObject({
    code: 'interval-unavailable',
    message: '"5m" is not in the intervals of "AAPL": 1m, 1h, 1D',
  });
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'Interval not available' });
  expect(t.feed.calls).toEqual(['resolve AAPL']);
  expect(vi.getTimerCount()).toBe(0);
});

test('rejects an invalid page', async () => {
  const t = await loaded(range(5, 6), [bar(4), bar(3)], range(3, 4));
  t.feed.emit(bar(6));
  t.loader.needOlder();
  await flush();
  expect(t.times()).toEqual([5, 6]);
  expect(t.errors[0]!.code).toBe('invalid-data');
  await tick(1);
  expect(t.times()).toEqual([3, 4, 5, 6]);
});

test('history in seconds: the developer hears why, the trader that there are no prices', async () => {
  const start = Date.UTC(2026, 0, 1);
  const right = range(0, 4).map(({ time, ...prices }) => ({ ...prices, time: start + time * 60_000 }));
  const t = await loaded(
    right.map((each) => ({ ...each, time: each.time / 1000 })),
    right,
  );
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'The data could not be read' });
  expect(t.errors[0]).toMatchObject({
    code: 'invalid-data',
    message: 'time 1767225840 looks like Unix seconds, and it must be Unix milliseconds',
  });
  await tick(1);
  expect(t.states.at(-1)).toEqual(live);
  expect(t.times()).toEqual(right.map(({ time }) => time));
});

test('what a request has failed with is shown as the datafeed says it', async () => {
  const t = await loaded(new Error('Try again in a minute'));
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'Try again in a minute' });
});

test('drops an invalid live bar', async () => {
  const t = await loaded([bar(1)]);
  t.feed.emit({ ...bar(1), close: NaN });
  expect(t.loader.bars).toEqual([bar(1)]);
  expect(t.errors[0]!.code).toBe('invalid-data');
  expect(t.states.at(-1)).toEqual(live);
});

test('switching symbol', async () => {
  const aapl = deferred();
  const t = await loaded(aapl.promise, [bar(7)]);
  const signal = t.feed.signals.at(-1)!;
  t.loader.load('MSFT', '1m');
  expect(t.loader.bars).toEqual([]);
  expect(signal.aborted).toBe(true);
  await flush();
  aapl.resolve([bar(1)]);
  await flush();
  expect(t.times()).toEqual([7]);
  expect(t.count('subscribe')).toBe(1);
});

test('same symbol reloads', async () => {
  const t = await loaded([bar(1)], [bar(2)]);
  t.loader.load('AAPL', '1m');
  expect(t.loader.bars).toEqual([]);
  await flush();
  expect(t.feed.calls.slice(3)).toEqual(['unsubscribe', 'resolve AAPL', 'bars latest', 'subscribe']);
  expect(t.times()).toEqual([2]);
});

test('subscribeBars throws', async () => {
  const t = setup([bar(1)], [bar(1), bar(2)]);
  const subscribe = vi.spyOn(t.feed, 'subscribeBars');
  const fail = () => {
    throw new Error('no socket');
  };
  subscribe.mockImplementationOnce(fail).mockImplementationOnce(fail);
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.errors[0]!.code).toBe('datafeed');
  expect(t.states.at(-1)).toEqual(stale);
  await tick(1);
  expect(subscribe).toHaveBeenCalledTimes(2);
  await tick(2);
  expect(subscribe).toHaveBeenCalledTimes(3);
  // the bars are seconds old by now, so they are repaired before the chart counts as live
  expect(t.times()).toEqual([1, 2]);
  expect(t.states.at(-1)).toEqual(live);
});

test.each([
  ['nothing', () => undefined],
  ['a promise', async () => () => {}],
])('a subscribeBars that returns %s is not live, is reported and is called again', async (_what, answer) => {
  const t = setup([bar(1)], [bar(1), bar(2)]);
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    t.feed.handlers.push(handlers);
    return answer() as unknown as () => void;
  });
  t.loader.load('AAPL', '1m');
  await flush();
  t.feed.emit(bar(1, 11));
  expect([t.states.at(-1), t.times()]).toEqual([stale, [1]]);
  const message = 'subscribeBars has to return a function that ends the subscription, and not a promise';
  expect(t.errors.map((error) => [error.code, error.message])).toEqual([['datafeed', message]]);
  await tick(1);
  expect([t.states.at(-1), t.times()]).toEqual([live, [1, 2]]);
});

test('switching unsubscribes', async () => {
  const t = await loaded([bar(1)], [bar(5)]);
  const old = t.feed.handlers[0]!;
  t.loader.load('MSFT', '1m');
  await flush();
  old.onBar(bar(9));
  old.onReconnect();
  old.onDisconnect();
  expect(t.count('unsubscribe')).toBe(1);
  expect(t.times()).toEqual([5]);
  expect(t.states.at(-1)).toEqual(live);
});

test('destroy', async () => {
  const older = deferred();
  const t = await loaded(range(5, 6), new Error('down'), older.promise);
  t.loader.needOlder();
  await tick(1); // the retry is now in flight
  const signal = t.feed.signals.at(-1)!;
  t.loader.destroy();
  const events = [t.states.length, t.errors.length, t.onBars.mock.calls.length];
  expect(signal.aborted).toBe(true);
  expect(t.count('unsubscribe')).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
  older.reject(new Error('late'));
  t.feed.emit(bar(9));
  t.feed.reconnect();
  t.loader.load('AAPL', '1m');
  t.loader.needOlder();
  t.loader.retry();
  await tick(60);
  expect([t.states.length, t.errors.length, t.onBars.mock.calls.length]).toEqual(events);
  expect(vi.getTimerCount()).toBe(0);
});

test('destroy clears a pending retry', async () => {
  const t = await loaded(new Error('down'));
  t.loader.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

test('old live bar', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const t = await loaded(range(5, 6));
  for (const time of [1, 2]) {
    t.feed.emit(bar(time));
    expect(t.times()).toEqual([5, 6]);
    expect(warn).toHaveBeenCalledTimes(1);
  }
});

test('first bar of a new listing', async () => {
  const t = await loaded([]);
  expect(t.states.at(-1)).toEqual({ kind: 'empty' });
  t.feed.emit(bar(1));
  expect(t.times()).toEqual([1]);
  expect(t.states.at(-1)).toEqual(live);
  expect(t.count('bars latest')).toBe(1);
});

test('datafeed reuses its bar object', async () => {
  const page = [bar(1), bar(2)];
  const t = await loaded(page);
  page[0]!.close = 99;
  const b = bar(3);
  t.feed.emit(bar(2));
  t.feed.emit(b);
  b.close = 99;
  b.time = 5;
  expect(t.loader.bars).toEqual([bar(1), bar(2), bar(3)]);
});

test('a load started by unsubscribe wins over the load that called it', async () => {
  const t = setup([bar(1)], [bar(2)]);
  let again = true;
  t.feed.subscribeBars = () => () => {
    if (!again) {
      return;
    }
    again = false;
    t.loader.load('ZZZ', '1m');
  };
  t.loader.load('AAPL', '1m');
  await flush();
  t.loader.load('MSFT', '1m');
  await flush();
  expect(t.feed.calls.filter((call) => call.startsWith('resolve'))).toEqual(['resolve AAPL', 'resolve ZZZ']);
  expect(t.times()).toEqual([2]);
});
