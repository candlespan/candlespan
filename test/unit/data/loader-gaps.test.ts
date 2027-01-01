import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, setup, stale, tick } from '../../helpers/loader-setup.ts';

// Minutes. The live bars are right all the time, but the history lags behind them, or some of them never came.

const M = 60_000;
const at = (minute: number, close?: number) => bar(minute * M, close);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
const times = (from: number, to: number) => range(from, to).map((b) => b.time);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('a page that ends before the waiting live bar does not close the gap', async () => {
  const t = await loaded(range(1, 10), range(5, 11), range(5, 14));
  t.feed.emit(at(14)); // the first live bar: 11 to 13 are missing
  await tick(0.999);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 10), stale]);
  await tick(0.001);
  expect(t.times()).toEqual(times(1, 14));
  expect(t.states.at(-1)).toEqual(live);
  expect(t.errors).toEqual([]);
});

test('the last bar once more after a reconnect does not hide that the page lacks the first new one', async () => {
  const page = deferred();
  const t = await loaded(range(1, 10), page.promise, range(5, 14));
  t.feed.emit(at(10));
  t.feed.reconnect();
  t.feed.emit(at(10));
  t.feed.emit(at(14));
  page.resolve(range(5, 12));
  await tick(1);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 14), live]);
});

test.each([
  ['the first new one after a page that lacks some asks again', range(5, 12), [at(14)], 14, 3],
  ['a page that ends with it has nothing to prove', range(5, 10), [at(11)], 11, 2],
  ['one more of the last bar on the page is enough', range(5, 12), [at(12), at(13)], 13, 2],
])('the last bar once more before the page of a reconnect: %s', async (_name, page, bars, newest, requests) => {
  const t = await loaded(range(1, 10), page, range(5, 14));
  t.feed.emit(at(10));
  t.feed.reconnect();
  t.feed.emit(at(10));
  await tick(1);
  for (const bar of bars) {
    t.feed.emit(bar);
  }
  await tick(1);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, newest), live]);
  expect(t.feed.calls.filter((call) => call === 'bars latest')).toHaveLength(requests);
});

test('a page with the half-finished state of a bar that the live bar has closed is too old', async () => {
  const t = await loaded(range(1, 10), [at(9), at(10, 12)], [at(9), at(10, 15), at(11)]);
  t.feed.emit(at(11));
  await tick(60);
  expect(t.loader.bars.at(-2)).toEqual(at(10, 15));
  expect(t.states.at(-1)).toEqual(live);
});

test('the first live bar after a repair is checked like the first one after a subscription', async () => {
  const t = await loaded(range(1, 10), range(5, 11), range(5, 14));
  t.feed.disconnect();
  t.feed.reconnect();
  await flush(); // the page has 11, the market is at 14
  t.feed.emit(at(14));
  await tick(60);
  expect(t.times()).toEqual(times(1, 14));
  expect(t.states.at(-1)).toEqual(live);
});

test('a page that ends before a bar received before the last outage is too old', async () => {
  const t = await loaded(range(1, 10), deferred().promise, range(5, 11), range(5, 11), range(5, 20));
  t.feed.reconnect();
  t.feed.emit(at(14));
  t.feed.disconnect();
  t.feed.reconnect();
  await flush();
  expect(t.states.at(-1)).toEqual(stale);
  await tick(60);
  expect(t.times()).toEqual(times(1, 20));
});

test('a history that never has the open bar still gets live, after 1, 2 and 4 s', async () => {
  const t = await loaded(range(1, 10));
  const requests: number[] = [];
  const start = Date.now();
  t.feed.getBars = async () => (requests.push((Date.now() - start) / 1000), range(1, 10));
  t.feed.emit(at(11));
  await tick(6.999);
  expect(t.states.at(-1)).toEqual(stale);
  await tick(0.001);
  expect(t.states.at(-1)).toEqual(live);
  t.feed.emit(at(12)); // the next one needs no request
  await tick(60);
  expect(t.times()).toEqual(times(1, 12));
  expect(requests).toEqual([0, 1, 3, 7]);
  expect(t.errors).toEqual([]);
});

test('a quiet market and a history that never has the open bar: only a gap that was announced waits 7 s again', async () => {
  const t = await loaded(range(1, 10));
  const trades = range(1, 10);
  t.feed.getBars = async () => trades.slice(0, -1);
  /** One after a pause. Tells whether the chart shows it at once. */
  const trade = async (minute: number) => {
    await tick(180);
    trades.push(at(minute));
    t.feed.emit(at(minute));
    await flush();
    return t.states.at(-1);
  };
  expect([await trade(13), await trade(16), await trade(19)]).toEqual([stale, live, live]);
  t.feed.disconnect();
  t.feed.reconnect();
  await flush();
  expect([await trade(22), await trade(25)]).toEqual([stale, live]);
  expect(t.times()).toEqual(trades.map(({ time }) => time));

  t.loader.load('MSFT', '1m'); // that may have another history
  await flush();
  t.feed.emit(at(22));
  expect(await trade(28)).toEqual(stale);
});

test('a history that gets closed bars some seconds late and never has the open one: a stream that is back just after a new bar waits', async () => {
  const start = Date.UTC(2026, 5, 1);
  const minutes = (count: number) => Array.from({ length: count }, (_, i) => bar(start + i * M));
  vi.setSystemTime(start + 100.5 * M);
  const t = await loaded(minutes(100));
  t.feed.getBars = async () => minutes(Math.floor((Date.now() - start - 2000) / M));
  const run = async (from: number, to: number) => {
    for (let now = from; now < to; now += 5) {
      await tick((start + now * 1000 - Date.now()) / 1000);
      t.feed.emit(bar(start + Math.floor(now / 60) * M));
    }
  };
  await run(6031, 6600);
  await run(6721, 6780); // silent for two minutes
  expect(t.times()).toEqual(minutes(113).map(({ time }) => time));
  expect([t.states.at(-1), t.errors]).toEqual([live, []]);
});

test('a new repair waits 1 s again', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = async () => range(1, 10);
  t.feed.emit(at(11));
  await tick(3.5);
  t.feed.getBars = async () => (t.feed.calls.push('bars latest'), range(1, 10));
  t.feed.calls.length = 0;
  t.feed.reconnect();
  await tick(1);
  expect(t.feed.calls).toEqual(['bars latest', 'bars latest']);
  t.loader.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

test('a history that was rewritten further back than the page replaces the loaded bars', async () => {
  const split = (from: number, to: number) => range(from, to).map(({ time }) => bar(time, 5));
  const t = await loaded(range(51, 200), range(1, 50), split(101, 200), split(1, 100));
  t.loader.needOlder();
  await flush();
  t.feed.reconnect();
  await flush();
  expect(t.loader.bars).toEqual(split(101, 200));
  t.loader.needOlder(); // the older ones come back on demand
  await flush();
  expect(t.loader.bars).toEqual(split(1, 200));
});

test('one bar that the history has corrected does not cost the older ones', async () => {
  const t = await loaded(range(1, 10), [at(6), at(7), at(8, 11), at(9), at(10, 12)]);
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual(times(1, 10));
  expect(t.loader.bars.slice(-3)).toEqual([at(8, 11), at(9), at(10, 12)]);
});

/** Live in minute 11. From now on the history has only bars up to `end`, until it gets another one. */
async function behindLoaded(end: number) {
  const t = await loaded(range(1, 10));
  t.feed.emit(at(10));
  t.feed.emit(at(11, 15));
  const history = { bars: range(1, end), requests: 0 };
  t.feed.getBars = async () => (history.requests++, history.bars);
  t.feed.disconnect();
  t.feed.reconnect();
  return { ...t, history };
}

test('a history of closed bars only: after a reconnect the last bar stays as it was seen, and is not live until a live bar comes', async () => {
  const t = await behindLoaded(10);
  await tick(6.999);
  expect([t.states.at(-1), t.errors]).toEqual([stale, []]);
  await tick(3600); // the market may have closed at another price
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.loader.bars).toEqual([...range(1, 10), at(11, 15)]);
  expect(t.errors.map(({ code, message }) => [code, message])).toEqual([
    ['invalid-data', expect.stringContaining('last loaded bar')],
  ]);
  expect(t.history.requests).toBe(5); // a small page, then full ones
  t.history.bars = [...range(1, 10), at(11, 20)];
  t.feed.emit(at(12)); // the first live bar since then, so the next repair gets the end of that bar
  await tick(7);
  expect([t.states.at(-1), t.errors.length]).toEqual([live, 1]);
  expect(t.loader.bars.slice(-2)).toEqual([at(11, 20), at(12)]);
});

test('the same with live bars meanwhile: live after 1, 2 and 4 s', async () => {
  const t = await behindLoaded(10);
  t.feed.emit(at(11, 16));
  t.feed.emit(at(10, 12)); // the end of the bar before it, late
  await tick(6.999);
  expect([t.states.at(-1), t.loader.bars.at(-1)]).toEqual([stale, at(11, 15)]);
  await tick(0.001);
  expect([t.states.at(-1), t.loader.bars.slice(-2), t.errors.length]).toEqual([live, [at(10, 12), at(11, 16)], 1]);
  t.feed.emit(at(12));
  expect(t.times()).toEqual(times(1, 12));
  expect(t.states.at(-1)).toEqual(live);
});

test.each([11, 12])(
  'a live bar of minute %i and then another outage: only one from after it makes the chart live',
  async (minute) => {
    const t = await behindLoaded(10);
    t.feed.emit(at(minute, 16));
    t.feed.disconnect();
    t.feed.reconnect();
    t.feed.emit(at(10, 12));
    await tick(3600);
    expect([t.states.at(-1), t.loader.bars.at(-1), t.times()]).toEqual([stale, at(minute, 16), times(1, minute)]);
    t.feed.emit(at(minute, 17)); // without another request
    expect([t.states.at(-1), t.loader.bars.at(-1), t.errors.length]).toEqual([live, at(minute, 17), 1]);
  },
);

test('a live bar, another outage, and then a newer bar: what came between is fetched', async () => {
  const t = await behindLoaded(10);
  t.feed.emit(at(11, 16));
  t.feed.reconnect();
  await tick(7);
  t.history.bars = range(1, 14);
  t.feed.emit(at(14));
  await flush();
  expect([t.states.at(-1), t.times()]).toEqual([live, times(1, 14)]);
});

test('another symbol starts anew: it is live, a page that lacks two of its bars is stale, and its first subscription may fail', async () => {
  const t = await behindLoaded(10);
  t.feed.emit(at(11, 16));
  await tick(7);
  t.feed.reconnect();
  await tick(7);
  expect(t.states.at(-1)).toEqual(stale);
  t.history.bars = range(1, 12);
  t.loader.load('MSFT', '1m');
  await flush();
  expect(t.states.at(-1)).toEqual(live);
  t.history.bars = range(1, 10);
  t.feed.reconnect();
  await tick(60);
  expect(t.errors.at(-1)!.message).toContain('stale');
  t.history.bars = range(1, 12);
  t.feed.emit(at(12));
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce(() => {
    throw new Error('no socket');
  });
  t.loader.load('AAPL', '1m');
  await tick(1);
  t.history.bars = range(1, 14);
  t.feed.emit(at(14));
  await flush();
  expect([t.states.at(-1), t.times()]).toEqual([live, times(1, 14)]);
});

test.each([
  [false, 1],
  [false, 20],
  [true, 1],
  [true, 20],
])(
  'a last bar from the future, the first live one: %s, and the next trade %i s after a reconnect: never live',
  async (first, seconds) => {
    const t = await loaded(range(1, 10));
    t.feed.getBars = async () => range(1, 10);
    if (!first) {
      t.feed.emit(at(10));
    }
    t.feed.emit(at(60, 7));
    await tick(7);
    for (let i = 0; i < 3; i++) {
      t.feed.emit(at(10, 11 + i));
    }
    expect(t.states.at(-1)).toEqual(stale);
    t.states.length = 0;
    t.feed.disconnect();
    t.feed.reconnect();
    await tick(seconds);
    for (let i = 0; i < 6; i++) {
      t.feed.emit(at(10, 11 + (i % 2)));
      await tick(20);
    }
    expect(t.states).toEqual([]);
    expect(t.loader.bars.at(-1)).toEqual(at(60, 7));
  },
);

test('a history that is only some seconds late: its last bar comes, and nothing is reported', async () => {
  const t = await behindLoaded(10);
  await tick(5);
  t.history.bars = [...range(1, 10), at(11, 20)];
  await tick(2);
  expect([t.states.at(-1), t.loader.bars.at(-1), t.errors]).toEqual([live, at(11, 20), []]);
});

test('a page that lacks two loaded bars stays stale', async () => {
  const t = await behindLoaded(9);
  await tick(3600);
  expect([t.states.at(-1), t.times()]).toEqual([stale, times(1, 11)]);
  expect(t.errors.length).toBeGreaterThan(100);
  t.history.bars = range(1, 10);
  await tick(30 + 7);
  t.feed.emit(at(11));
  expect([t.states.at(-1), t.times()]).toEqual([live, times(1, 11)]);
});

test('a pause and a history that gets the last bar hours later: it waits each time, and no bar is lost', async () => {
  const t = await loaded(range(1, 10));
  t.feed.emit(at(10));
  for (let last = 10; last < 14; last++) {
    t.feed.getBars = async () => range(1, last - 1);
    await tick(3600);
    t.feed.emit(at(last + 1));
    await tick(6.999);
    expect(t.states.at(-1)).toEqual(stale);
    await tick(0.001);
    expect([t.states.at(-1), t.errors.length]).toEqual([live, last - 9]);
  }
  expect(t.times()).toEqual(times(1, 14));
});

test('a rewritten history that lacks the last loaded bar leaves no gap', async () => {
  const t = await behindLoaded(10);
  t.history.bars = range(1, 10).map(({ time }) => bar(time, 5));
  await tick(5);
  t.feed.emit(at(12, 5));
  await tick(2);
  expect(t.loader.bars).toEqual([...t.history.bars, at(11, 15), at(12, 5)]);
});

test('the same when it lacks also the bar that the page before it lacked', async () => {
  const t = await behindLoaded(10);
  t.feed.emit(at(12));
  await tick(7);
  t.history.bars = range(1, 10).map(({ time }) => bar(time, 5));
  t.feed.reconnect();
  t.feed.emit(at(12, 5));
  await tick(7);
  expect([t.states.at(-1), t.loader.bars]).toEqual([live, [...t.history.bars, at(11, 15), at(12, 5)]]);
});

/** Live since minute 10, then silent for a time. */
async function silent(seconds: number, ...pages: Parameters<typeof loaded>) {
  const t = await loaded(range(1, 10), ...pages);
  t.feed.emit(at(10));
  await tick(seconds);
  return t;
}

test('a newer live bar after a pause without any: the chart fetches what is missing', async () => {
  const t = await silent(7200, range(100, 130), range(5, 99));
  t.feed.emit(at(130));
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 10), stale]);
  await flush();
  expect([t.times(), t.states.at(-1), t.errors]).toEqual([times(1, 130), live, []]);
});

test('the same if the datafeed sends the end of its last bar first', async () => {
  const t = await silent(7200, range(5, 130));
  t.feed.emit(at(10, 11));
  t.feed.emit(at(130));
  await flush();
  expect(t.times()).toEqual(times(1, 130));
});

test.each([
  [30, 12], // a market without a trade in minute 11
  [31, 11], // the next bar
])('%i s without a live bar and then minute %i: no request', async (seconds, minute) => {
  const t = await silent(seconds);
  t.feed.emit(at(minute));
  await tick(60);
  expect(t.times()).toEqual([...times(1, 10), minute * M]);
  expect(t.count('bars latest')).toBe(1);
});

test('a pause during a repair: its page is from before the missing bars', async () => {
  const page = deferred();
  const t = await loaded(range(1, 10), page.promise, range(5, 130));
  t.feed.reconnect();
  t.feed.emit(at(11));
  await tick(50);
  t.feed.emit(at(130));
  page.resolve(range(5, 11));
  await flush();
  expect(t.states.at(-1)).toEqual(stale);
  await tick(1);
  expect(t.times()).toEqual(times(1, 130));
  expect(t.states.at(-1)).toEqual(live);
});

test('a reconnect during a repair: the first live bar after it tells whether the page is too old', async () => {
  const t = await loaded(range(1, 3), range(1, 3), range(1, 6), range(1, 8));
  t.feed.emit(at(4)); // the page lacks it, so it is asked for again later
  await flush();
  t.feed.disconnect();
  t.feed.reconnect();
  t.feed.emit(at(8)); // the next page ends with 6: it has bar 4, but not bar 7, which nobody has seen
  await tick(10);
  expect(t.times()).toEqual(times(1, 8));
  expect(t.states.at(-1)).toEqual(live);
});

// A new listing: the first page is empty, and nothing but the history can tell whether the first live bar is the first one.

const both = [at(0, 100), at(1, 110)];
const asked = (t: Awaited<ReturnType<typeof loaded>>) => t.feed.calls.filter((call) => call.startsWith('bars'));

test('a new listing that has traded before its first live bar gets the bar before it', async () => {
  const older = deferred();
  const t = await loaded([], older.promise);
  t.feed.emit(at(1, 110));
  expect([t.times(), t.states.at(-1), t.loader.complete]).toEqual([[M], live, false]);
  older.resolve([at(0, 100)]);
  await tick(3600);
  expect([t.loader.bars, t.states.at(-1)]).toEqual([both, live]);
  expect([asked(t), t.errors, vi.getTimerCount()]).toEqual([['bars latest', `bars before ${M}`], [], 0]);
});

test('the same when the first live bar comes long after the subscription, and more bars come before the answer', async () => {
  const older = deferred();
  const t = await loaded([], [], older.promise);
  await tick(70);
  expect(t.states.at(-1)).toEqual({ kind: 'empty' });
  t.feed.emit(at(1, 110));
  t.feed.emit(at(2, 120));
  older.resolve([at(0, 100)]);
  await tick(3600);
  expect([t.loader.bars, t.states.at(-1)]).toEqual([[...both, at(2, 120)], live]);
  expect([asked(t).slice(2), t.errors]).toEqual([[`bars before ${M}`], []]);
});

test('the same when the first live bar comes while the chart subscribes', async () => {
  const t = setup([], [at(0, 100)]);
  const subscribeBars = t.feed.subscribeBars.bind(t.feed);
  t.feed.subscribeBars = (request, handlers) => {
    handlers.onBar(at(1, 110));
    return subscribeBars(request, handlers);
  };
  t.loader.load('AAPL', '1m');
  await tick(1);
  expect([t.loader.bars, t.states.at(-1), asked(t).length]).toEqual([both, live, 2]);
});

test('a new listing whose history is still empty is live all the time, and asked for once', async () => {
  const t = await loaded([]);
  for (const minute of [1, 2, 3]) {
    t.feed.emit(at(minute));
    await tick(20);
    t.loader.needOlder();
  }
  expect([t.states, t.loader.complete]).toEqual([[{ kind: 'loading' }, { kind: 'empty' }, live], true]);
  expect([asked(t), t.errors, vi.getTimerCount()]).toEqual([['bars latest', `bars before ${M}`], [], 0]);
});

test('a new listing whose history lacks only the open bar is live all the time', async () => {
  const t = await loaded([]);
  t.feed.getBars = async () => [at(0, 100)];
  t.feed.emit(at(1, 110));
  await tick(3600);
  expect([t.loader.bars, t.errors]).toEqual([both, []]);
  expect(t.states).toEqual([{ kind: 'loading' }, { kind: 'empty' }, live]);
});

test('a history that fails for the bars before the first live one is asked again, and the chart stays live', async () => {
  const t = await loaded([], new Error('down'), [at(0, 100)]);
  t.feed.emit(at(1, 110));
  await tick(1);
  expect([t.loader.bars, t.errors.length]).toEqual([both, 1]);
  expect(t.states).toEqual([{ kind: 'loading' }, { kind: 'empty' }, live]);
});

test('a history that is some seconds late for a new listing: not live until the bars between are there', async () => {
  const t = await loaded([], [at(0)], range(0, 2), range(0, 4));
  t.feed.emit(at(4));
  await flush();
  expect([t.times(), t.states.at(-1)]).toEqual([[0, 4 * M], stale]);
  await tick(1);
  expect([t.times(), t.states.at(-1), t.errors]).toEqual([times(0, 4), live, []]);
});

test('bars of a new listing that the history never has: an error says so, and the chart is live after 7 s', async () => {
  const t = await loaded([]);
  t.feed.getBars = async () => [at(0)];
  t.feed.emit(at(4));
  await tick(6.999);
  expect(t.states.at(-1)).toEqual(stale);
  await tick(0.001);
  expect([t.times(), t.states.at(-1)]).toEqual([[0, 4 * M], live]);
  await tick(3600);
  expect(t.errors.map(({ message }) => message)).toEqual([
    expect.stringContaining('may be missing after 1970-01-01T00:00'),
  ]);
});

test('a new listing whose connection is lost before the answer: the repair goes back to the hole', async () => {
  const older = deferred();
  const t = await loaded([], older.promise, range(0, 4));
  t.feed.emit(at(4));
  t.feed.disconnect();
  older.resolve([at(0)]);
  await tick(60);
  expect([t.times(), t.states.at(-1), asked(t).length]).toEqual([[0, 4 * M], stale, 2]);
  t.feed.reconnect();
  await flush();
  expect([t.times(), t.states.at(-1), t.errors]).toEqual([times(0, 4), live, []]);
});

test('the first live bar while an empty newest page is on its way: the bars before it are asked for after that page', async () => {
  const page = deferred();
  const t = await loaded([], page.promise, [at(0, 100)]);
  await tick(1); // the first look into a quiet market
  t.feed.emit(at(1, 110));
  page.resolve([]);
  await tick(3600);
  expect([t.loader.bars, t.states.at(-1), t.errors]).toEqual([both, live, []]);
  expect(asked(t)).toEqual(['bars latest', 'bars latest', `bars before ${M}`]);
});

test('a chart that is destroyed when the bars before the first live one come asks for nothing more', async () => {
  const older = deferred();
  const t = await loaded([], older.promise);
  t.feed.emit(at(4));
  await flush();
  t.onBars.mockImplementation(() => t.loader.destroy());
  older.resolve([at(0)]);
  await tick(60);
  expect([asked(t).length, t.errors, vi.getTimerCount()]).toEqual([2, [], 0]);
});
