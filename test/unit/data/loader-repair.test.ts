import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, range, setup, stale, tick } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('reconnect repairs across pages', async () => {
  const t = await loaded(range(1, 10));
  t.feed.pages = [range(31, 40), range(21, 30), range(9, 20)];
  const getBars = vi.spyOn(t.feed, 'getBars');
  t.onBars.mockClear();
  t.feed.disconnect();
  expect(t.states.at(-1)).toEqual(stale);
  t.feed.reconnect();
  await flush();
  expect(t.feed.calls.slice(-3)).toEqual(['bars latest', 'bars before 31', 'bars before 21']);
  // The newest one mostly closes the gap, and a small one is there sooner.
  expect(getBars.mock.calls.map(([request]) => (request as { limit?: number }).limit)).toEqual([100, 1000, 1000]);
  expect(t.times()).toEqual(range(1, 40).map((b) => b.time));
  expect(t.onBars.mock.calls).toEqual([[30]]);
  expect(t.states.at(-1)).toEqual(live);
});

test('a repair page with nothing older ends the paging', async () => {
  const t = await loaded(range(1, 3), range(8, 9), range(8, 9));
  t.feed.reconnect();
  await flush();
  expect(t.count('bars before 8')).toBe(1);
  expect(t.feed.calls.at(-1)).toBe('bars before 8');
  expect(t.times()).toEqual([8, 9]); // never connected to bar 3, so the old bars go
  expect(t.states.at(-1)).toEqual(live);
});

test('a repair that cannot connect replaces the bars', async () => {
  const t = await loaded(range(1, 10), []);
  t.loader.needOlder(); // ends history
  await flush();
  t.feed.pages = [range(31, 40), []];
  t.onBars.mockClear();
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual(range(31, 40).map((b) => b.time));
  expect(t.onBars.mock.calls).toEqual([[10]]);
  expect(t.states.at(-1)).toEqual(live);
  t.loader.needOlder();
  expect(t.feed.calls.at(-1)).toBe('bars before 31');
});

test('a repair that gets an empty small and an empty full page is retried', async () => {
  const t = await loaded(range(1, 10), [], [], range(5, 12));
  t.feed.reconnect();
  await flush();
  expect(t.errors[0]!.code).toBe('invalid-data');
  expect(t.times()).toEqual(range(1, 10).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(stale);
  await tick(1);
  expect(t.times()).toEqual(range(1, 12).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(live);
});

test('live bars wait during a repair', async () => {
  const page = deferred();
  const t = await loaded(range(1, 10), page.promise);
  t.onBars.mockClear();
  t.feed.reconnect();
  t.feed.emit(bar(41, 12));
  expect(t.times()).toEqual(range(1, 10).map((b) => b.time));
  page.resolve(range(10, 41));
  await flush();
  expect(t.loader.bars).toEqual([...range(1, 40), bar(41, 12)]);
  expect(t.onBars.mock.calls).toEqual([[31]]);
});

test('a waiting bar older than the repaired bars is ignored silently', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const page = deferred();
  const t = await loaded(range(1, 2), page.promise);
  t.feed.reconnect();
  t.feed.emit(bar(3, 77));
  page.resolve(range(2, 5));
  await flush();
  expect(t.loader.bars).toEqual(range(1, 5));
  expect(warn).not.toHaveBeenCalled();
});

test('reconnect during a repair', async () => {
  const first = deferred();
  const t = await loaded(range(1, 3), first.promise, range(2, 8));
  t.feed.reconnect();
  const signal = t.feed.signals.at(-1)!;
  t.feed.reconnect();
  expect(signal.aborted).toBe(true);
  first.resolve(range(3, 5));
  await flush();
  expect(t.times()).toEqual(range(1, 8).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(live);
});

test('reconnect during a repair without loaded bars', async () => {
  const first = deferred();
  const t = await loaded([], first.promise, range(2, 8));
  t.feed.reconnect();
  t.feed.reconnect();
  await flush();
  first.resolve(range(3, 5));
  await flush();
  expect(t.times()).toEqual(range(2, 8).map((b) => b.time));
});

test('disconnect during a repair stays not live until the next repair', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise);
  t.feed.reconnect();
  t.feed.disconnect();
  page.resolve(range(3, 5));
  await flush();
  expect(t.times()).toEqual([1, 2, 3, 4, 5]);
  expect(t.states.at(-1)).toEqual(stale);
  t.feed.emit(bar(9)); // appending it would hide the gap from the next repair
  expect(t.times()).toEqual([1, 2, 3, 4, 5]);
  t.feed.pages = [range(5, 9)];
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual(range(1, 9).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(live);
});

test('a repair drops the pending older page', async () => {
  const older = deferred();
  const t = await loaded(range(5, 6), older.promise, range(6, 7));
  t.loader.needOlder();
  const signal = t.feed.signals.at(-1)!;
  t.feed.reconnect();
  expect(signal.aborted).toBe(true);
  await flush();
  older.resolve([bar(1)]);
  await flush();
  expect(t.times()).toEqual([5, 6, 7]);
  t.loader.needOlder();
  expect(t.feed.calls.at(-1)).toBe('bars before 5');
});

test('failed repair keeps bars', async () => {
  const t = await loaded(range(1, 3), new Error('down'), range(3, 4));
  const getBars = vi.spyOn(t.feed, 'getBars');
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual([1, 2, 3]);
  expect(t.states.at(-1)).toEqual(stale);
  await tick(1);
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.states.at(-1)).toEqual(live);
  // The retry is the full page: a datafeed may answer a small one with an error every time.
  expect(getBars.mock.calls.map(([request]) => (request as { limit?: number }).limit)).toEqual([100, 1000]);
});

test('a small repair page that is empty or stale: the full one follows at once, without an error', async () => {
  for (const small of [[], range(1, 9)]) {
    const t = await loaded(range(1, 10), small, range(5, 12));
    t.feed.reconnect();
    await flush();
    expect(t.times()).toEqual(range(1, 12).map((b) => b.time));
    expect([t.states.at(-1), t.errors]).toEqual([live, []]);
  }
});

test('an invalid small repair page is reported, although the full one after it is right', async () => {
  const t = await loaded(range(1, 3), [...range(3, 4)].reverse(), range(3, 4));
  t.feed.reconnect();
  await flush();
  await tick(1);
  expect([t.times(), t.states.at(-1)]).toEqual([[1, 2, 3, 4], live]);
  expect(t.errors.map((error) => error.code)).toEqual(['invalid-data']);
});

test('a reconnect with no loaded bars fetches the missed ones', async () => {
  const page = deferred();
  const t = await loaded([], page.promise);
  t.feed.disconnect();
  t.feed.reconnect();
  t.feed.emit(bar(61));
  expect(t.times()).toEqual([]);
  expect(t.states.at(-1)).toEqual({ kind: 'empty' });
  page.resolve(range(1, 61));
  await flush();
  expect(t.times()).toEqual(range(1, 61).map((b) => b.time));
  expect(t.onBars.mock.calls).toEqual([[61]]);
  expect(t.states.at(-1)).toEqual(live);
  t.loader.needOlder(); // history is no longer "ended"
  expect(t.feed.calls.at(-1)).toBe('bars before 1');
});

test('an empty page is a valid repair when no bars are loaded', async () => {
  const t = await loaded([], []);
  t.feed.reconnect();
  await flush();
  expect(t.count('bars latest')).toBe(2);
  expect(t.errors).toEqual([]);
  expect(t.states.at(-1)).toEqual({ kind: 'empty' });
  expect(vi.getTimerCount()).toBe(0);
  t.feed.emit(bar(1));
  expect(t.states.at(-1)).toEqual(live);
});

test('a late subscription with no loaded bars runs a repair', async () => {
  const t = setup([], range(1, 3));
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce(() => {
    throw new Error('no socket');
  });
  t.loader.load('AAPL', '1m');
  await flush();
  await tick(1);
  expect(t.times()).toEqual([1, 2, 3]);
  expect(t.states.at(-1)).toEqual(live);
});

test('a stale newest page is not a repair', async () => {
  const t = await loaded(range(1, 10), range(9, 9), range(1, 8), range(10, 21));
  t.feed.disconnect();
  t.feed.reconnect();
  await flush();
  expect(t.errors[0]!.code).toBe('invalid-data');
  expect(t.times()).toEqual(range(1, 10).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(stale);
  t.feed.emit(bar(21));
  expect(t.times()).toEqual(range(1, 10).map((b) => b.time));
  await tick(1);
  expect(t.times()).toEqual(range(1, 21).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(live);
});

test('a disconnect from a subscribe attempt that threw is forgotten', async () => {
  const t = setup(range(1, 3), [bar(3)]);
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    handlers.onDisconnect();
    throw new Error('no socket');
  });
  t.loader.load('AAPL', '1m');
  await flush();
  await tick(1);
  t.feed.emit(bar(3)); // nothing was missed since the repair
  t.feed.emit(bar(4));
  t.feed.emit(bar(5));
  expect(t.times()).toEqual([1, 2, 3, 4, 5]);
  expect(t.states.at(-1)).toEqual(live);
});

test('handlers of a subscribe attempt that threw are ignored', async () => {
  const t = setup(range(1, 3), [bar(3)]);
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    t.feed.handlers.push(handlers);
    throw new Error('still connecting');
  });
  t.loader.load('AAPL', '1m');
  await flush();
  await tick(1);
  const dead = t.feed.handlers[0]!;
  dead.onDisconnect();
  dead.onBar(bar(9));
  dead.onReconnect();
  await flush();
  t.feed.emit(bar(3));
  t.feed.emit(bar(4));
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.states.at(-1)).toEqual(live);
  expect(t.count('bars latest')).toBe(2);
});

test('a restarted repair does not overwrite its page with a bar from before the restart', async () => {
  const t = await loaded(range(1, 40), deferred().promise, [bar(40), bar(41, 15)]);
  t.feed.reconnect();
  t.feed.emit(bar(41, 12));
  t.feed.disconnect();
  t.feed.reconnect();
  await flush();
  expect(t.loader.bars.at(-1)).toEqual(bar(41, 15));
  expect(t.states.at(-1)).toEqual(live);
});

test('a restart during the retry delay does not keep a waiting bar over the page', async () => {
  const t = await loaded(range(1, 40), new Error('down'), [bar(40), bar(41, 15)]);
  t.feed.reconnect();
  await flush();
  t.feed.emit(bar(41, 12));
  t.feed.disconnect();
  t.feed.reconnect();
  await flush();
  expect(t.loader.bars.at(-1)).toEqual(bar(41, 15));
  expect(t.states.at(-1)).toEqual(live);
});

test('after a restart, newer waiting bars and fresh updates still apply', async () => {
  const second = deferred();
  const t = await loaded(range(1, 40), deferred().promise, second.promise);
  t.feed.reconnect();
  t.feed.emit(bar(41, 12));
  t.feed.emit(bar(42, 12));
  t.feed.reconnect();
  t.feed.emit(bar(42, 17));
  second.resolve([bar(40), bar(41, 15), bar(42)]);
  await flush();
  expect(t.loader.bars.slice(-2)).toEqual([bar(41, 15), bar(42, 17)]);
});

test('a waiting bar applies over the page of a retry without a restart', async () => {
  const t = await loaded(range(1, 40), new Error('down'), [bar(40), bar(41, 11)]);
  t.feed.reconnect();
  await flush();
  t.feed.emit(bar(41, 12));
  await tick(1);
  expect(t.loader.bars.at(-1)).toEqual(bar(41, 12));
});

test('a waiting bar does not reopen a history that the empty repair page left ended', async () => {
  const page = deferred();
  const t = await loaded([], page.promise);
  t.feed.reconnect();
  t.feed.emit(bar(61));
  page.resolve([]);
  await flush();
  expect(t.times()).toEqual([61]);
  const calls = t.feed.calls.length;
  t.loader.needOlder();
  expect(t.feed.calls.length).toBe(calls);
});

test('a gap of 200 pages goes live although every 100th request fails', async () => {
  const t = await loaded(range(1, 10));
  let requests = 0;
  t.feed.getBars = async ({ before = 200_001 }: { before?: number }) => {
    if (++requests % 100 === 0) {
      throw new Error('429');
    }
    return range(Math.max(1, before - 1000), before - 1);
  };
  t.onBars.mockClear();
  t.feed.reconnect();
  await tick(60);
  expect(t.states.at(-1)).toEqual(live);
  expect(t.loader.bars).toEqual(range(180_001, 200_000)); // no older bars next to a hole
  expect(t.onBars.mock.calls).toEqual([[20_000]]);
  t.loader.needOlder();
  await flush();
  expect(t.loader.bars).toEqual(range(179_001, 200_000));
});

test.each([
  [range(1, 40), [bar(40)]],
  [[], []],
])('a bar that only the time before a restart brought is kept when the page of %j lacks it', async (bars, page) => {
  const t = await loaded(bars, deferred().promise, page, page, page, page);
  t.feed.reconnect();
  t.feed.emit(bar(41, 12));
  t.feed.reconnect();
  await tick(7); // as long as a newer page may still have it
  expect(t.loader.bars).toEqual([...bars, bar(41, 12)]);
  expect(t.states.at(-1)).toEqual(stale); // the end of that bar may be missing
  t.feed.emit(bar(41, 13));
  expect([t.states.at(-1), t.loader.bars.at(-1)]).toEqual([live, bar(41, 13)]);
});

test('a reconnect during the wait for a retry asks at once, and later waits start at 1 s again', async () => {
  const e = new Error('down');
  const t = await loaded(range(1, 3), e, e, e, range(3, 4));
  t.feed.reconnect();
  await tick(1);
  expect(t.count('bars latest')).toBe(3);
  t.feed.reconnect();
  await flush();
  expect(t.count('bars latest')).toBe(4);
  await tick(1);
  expect(t.times()).toEqual([1, 2, 3, 4]);
  await tick(60);
  expect(t.count('bars latest')).toBe(5);
});

test('a reconnect drops the pending retry of an older page', async () => {
  const t = await loaded(range(5, 6), new Error('down'), range(6, 7));
  t.loader.needOlder();
  await flush();
  t.feed.reconnect();
  await tick(60);
  expect(t.times()).toEqual([5, 6, 7]);
  expect(t.count('bars before 5')).toBe(1);
});
