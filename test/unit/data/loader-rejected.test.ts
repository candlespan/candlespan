import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader } from '../../../src/data/loader.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { deferred, flush, live, loaded, range, setup, stale, tick } from '../../helpers/loader-setup.ts';

// Live bars that cannot be used: invalid ones and those older than the last bar. The price stands still meanwhile.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Test = Awaited<ReturnType<typeof loaded>>;
const bad = (time: number) => ({ ...bar(time), close: '12.5' }) as unknown as Bar;
const emit = (t: Test, ...bars: Bar[]) => bars.forEach((each) => t.feed.emit(each));
const times = (from: number, to: number) => range(from, to).map((b) => b.time);

test('the third invalid live bar in a row makes the chart not live and is reported once', async () => {
  const t = await loaded([bar(1)]);
  emit(t, bad(1), bad(1));
  expect(t.states.at(-1)).toEqual(live);
  for (let i = 0; i < 50; i++) {
    emit(t, bad(1));
  }
  expect(t.states).toEqual([{ kind: 'loading' }, live, stale]);
  expect(t.errors.map((error) => error.code)).toEqual(['invalid-data', 'invalid-data', 'invalid-data']);
  expect(t.errors[0]!.message).toBe('close must be a finite number, got string 12.5');
  expect(t.errors[2]!.message).toContain('3 live bars in a row');
  expect(t.errors[2]!.message).toContain('close must be a finite number, got string 12.5');
});

test('the third older live bar in a row makes the chart not live and is reported once', async () => {
  const day = Date.UTC(2026, 0, 10);
  const t = await loaded([bar(day - 86_400_000), bar(day, 50)]);
  for (let i = 0; i < 50; i++) {
    emit(t, bar(day - 3_600_000, 60 + i)); // midnight in Warsaw
  }
  expect(t.loader.bars.at(-1)).toEqual(bar(day, 50));
  expect(t.states.at(-1)).toEqual(stale);
  // Also for a stream that only repeats itself, which is no error: its times can be in another unit.
  expect(vi.mocked(console.warn).mock.calls).toEqual([
    [expect.stringMatching(/older.*2026-01-09T23:00:00.000Z.*2026-01-10T00:00:00.000Z.*unit/)],
  ]);
  expect(t.errors.map((error) => error.code)).toEqual(['invalid-data']);
  expect(t.errors[0]!.message).toContain('2026-01-09T23:00:00.000Z');
  expect(t.errors[0]!.message).toContain('2026-01-10T00:00:00.000Z');
});

test('an accepted bar starts the count again', async () => {
  const t = await loaded(range(1, 3));
  emit(t, bad(3), bar(2, 7), bar(3), bar(2, 8), bad(3), bar(3), bar(4));
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.count('bars latest')).toBe(1);
});

test('the first good bar after rejected ones repairs the hole that they left', async () => {
  const t = await loaded(range(1, 3), range(2, 7));
  emit(t, bar(3), bad(4), bad(5), bad(6), bar(7, 70));
  await tick(0.999);
  expect(t.times()).toEqual([1, 2, 3]); // appending it would hide the hole
  expect(t.states.at(-1)).toEqual(stale);
  await tick(0.001);
  expect(t.times()).toEqual(times(1, 7));
  expect(t.loader.bars.at(-1)).toEqual(bar(7, 70));
  expect(t.states.at(-1)).toEqual(live);
  expect(t.errors).toHaveLength(3);

  // Bars were accepted, so the next time is news.
  emit(t, bad(7), bad(7), bad(7));
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors).toHaveLength(6);
});

test('a last bar in the future stays not live without asking for anything', async () => {
  const t = await loaded(range(1, 3));
  emit(t, bar(3), bar(5000));
  for (let i = 0; i < 1000; i++) {
    emit(t, bar(4 + i));
  }
  await tick(3600);
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.count('bars latest')).toBe(1);
  expect(t.errors).toHaveLength(1);

  // A reconnect cannot help: every page ends before that bar.
  t.feed.getBars = async () => (t.feed.calls.push('bars latest'), range(1, 100));
  t.feed.disconnect();
  t.feed.reconnect();
  for (let i = 0; i < 60; i++) {
    emit(t, bar(4 + i), bar(5 + i), bar(6 + i), bar(5000));
    await tick(1);
  }
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.count('bars latest')).toBeLessThanOrEqual(1 + 7); // after 1, 2, 4, 8, 16 and 30 s
});

test.each([
  ['works', [1, 2, 4, 8, 16, 30]],
  ['fails', [1, 1, 2, 4, 8, 16, 30]], // the first retry of a request that itself waited
])('a stream that keeps changing between good and bad bars: history %s', async (history, delays) => {
  const t = await loaded(range(1, 3));
  const requests: number[] = [];
  const start = Date.now();
  t.feed.getBars = async () => {
    requests.push((Date.now() - start) / 1000);
    if (history === 'fails') {
      throw new Error('429');
    }
    return range(1, 3);
  };
  for (let i = 0; i < 1200; i++) {
    emit(t, bad(3), bad(3), bad(3), bar(3, i));
    await tick(0.1);
  }
  const gaps = requests.map((time, i) => time - (requests[i - 1] ?? 0));
  expect(gaps.length).toBeGreaterThan(5);
  gaps.forEach((gap, i) => expect(gap).toBeGreaterThanOrEqual((delays[i] ?? 30) - 0.001));
});

test('a stream that keeps changing between good and older bars is reported once each time the price stands still', async () => {
  const t = await loaded(range(1, 3), ...Array.from({ length: 40 }, () => range(1, 3)));
  for (let i = 1; i <= 100; i++) {
    emit(t, bar(1, 10 + i), bar(2, 10 + i), bar(1, 50 + i), bar(3, i));
    await tick(0.25);
  }
  const stops = t.states.filter((state) => state.kind === 'ready' && !state.live).length;
  expect(stops).toBeGreaterThan(1);
  expect(t.errors).toHaveLength(stops);
});

test('a stream of a broken connection that keeps changing between good and bad bars is reported once', async () => {
  const t = await loaded(range(1, 3));
  t.feed.disconnect();
  for (let i = 0; i < 9; i++) {
    emit(t, bar(1, 10 + i), bar(2, 10 + i), bar(1, 50 + i), bar(3, i));
  }
  expect(t.errors).toHaveLength(1);
});

test('a reconnect between good bars lets the next recovery start after 1 s again', async () => {
  const t = await loaded(range(1, 3), ...Array.from({ length: 5 }, () => range(1, 3)));
  const recover = () => emit(t, bad(3), bad(3), bad(3), bar(3));
  recover();
  await tick(1);
  recover();
  await tick(1);
  expect(t.states.at(-1)).toEqual(stale);
  t.feed.reconnect();
  await flush();
  expect(t.states.at(-1)).toEqual(live);
  recover();
  await tick(1);
  expect(t.states.at(-1)).toEqual(live);
});

test('rejected bars during a repair keep the chart not live after it', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise, range(3, 6));
  t.feed.reconnect();
  emit(t, bar(2, 7), bad(4), bar(1, 7));
  page.resolve(range(3, 4));
  await flush();
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors).toHaveLength(2);
  emit(t, bar(6));
  await tick(1);
  expect(t.times()).toEqual(times(1, 6));
  expect(t.states.at(-1)).toEqual(live);
});

test('a page from before the rejected bars does not count as a repair', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise, range(3, 7));
  t.feed.reconnect();
  emit(t, bad(5), bad(5), bad(6), bar(7));
  page.resolve(range(3, 4));
  await flush();
  expect(t.times()).toEqual([1, 2, 3]); // 5 and 6 are missing
  expect(t.states.at(-1)).toEqual(stale);
  await tick(1);
  expect(t.times()).toEqual(times(1, 7));
  expect(t.states.at(-1)).toEqual(live);
});

test('the same when that page reaches the last loaded bar', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise, range(3, 6));
  t.feed.reconnect();
  emit(t, bar(4), bad(5), bad(5), bad(5), bar(6));
  page.resolve(range(3, 4));
  await flush();
  expect(t.states.at(-1)).toEqual(stale); // 5 is missing
  await tick(1);
  expect(t.times()).toEqual(times(1, 6));
  expect(t.states.at(-1)).toEqual(live);
});

test('older bars that waited for a repair are counted, newer ones that the page overtook are not', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise);
  t.feed.reconnect();
  emit(t, bar(4), bar(5), bar(6));
  page.resolve(range(1, 9));
  await flush();
  expect(t.states.at(-1)).toEqual(live);
  expect(t.errors).toEqual([]);

  const second = deferred();
  t.feed.pages = [second.promise];
  t.feed.reconnect();
  emit(t, bar(500), bar(10), bar(11), bar(12)); // the first one is from the future
  second.resolve(range(9, 12));
  await flush();
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors).toHaveLength(1);
});

test('a reconnect in the middle of a hanging repair starts over, also after rejected bars', async () => {
  const t = await loaded(range(1, 3), deferred().promise, range(3, 6));
  t.feed.reconnect();
  const signal = t.feed.signals.at(-1)!;
  emit(t, bad(4), bad(5), bad(6));
  t.feed.reconnect();
  t.feed.disconnect();
  t.feed.reconnect();
  expect(signal.aborted).toBe(true);
  await tick(1);
  expect(t.times()).toEqual(times(1, 6));
  expect(t.states.at(-1)).toEqual(live);
  expect(t.count('bars latest')).toBe(3);
  t.loader.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

test('one rejected bar of long ago does not make the next repair longer', async () => {
  const t = await loaded([bar(1), ...range(10, 12)], range(12, 13));
  emit(t, bar(5), bar(12));
  t.feed.reconnect();
  await flush();
  expect(t.feed.calls.at(-1)).toBe('bars latest');
  expect(t.times()).toEqual([1, 10, 11, 12, 13]);
});

test('a reconnect after rejected bars repairs like a retry and does not repeat the report', async () => {
  const t = await loaded(range(1, 3), range(3, 6));
  emit(t, bad(4), bad(5), bad(6));
  expect(t.errors).toHaveLength(3);
  t.feed.disconnect();
  t.feed.reconnect();
  await tick(1);
  expect(t.times()).toEqual(times(1, 6));
  expect(t.states.at(-1)).toEqual(live); // the price is the current one
  emit(t, bad(6), bad(6), bad(6));
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors).toHaveLength(3);
});

test('a good bar after such a reconnect makes the next stop news again', async () => {
  const t = await loaded(range(1, 3), range(3, 6));
  emit(t, bad(4), bad(5), bad(6));
  t.feed.disconnect();
  t.feed.reconnect();
  await tick(1);
  emit(t, bar(6, 60));
  expect(t.states.at(-1)).toEqual(live);
  t.errors.length = 0;
  emit(t, bad(6), bad(6), bad(6));
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors.at(-1)!.message).toContain('3 live bars in a row');
});

test('a stop during a repair is not reported again after it, also when a good bar has waited before', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise);
  t.feed.reconnect();
  emit(t, bar(4), bad(4), bad(4), bad(4));
  expect(t.errors).toHaveLength(3);
  page.resolve(range(3, 4));
  await flush();
  expect(t.states.at(-1)).toEqual(stale);
  emit(t, bad(4), bad(4), bad(4));
  expect(t.errors).toHaveLength(3);
});

test('a disconnect after rejected bars waits for the reconnect', async () => {
  const t = await loaded(range(1, 3), range(3, 6));
  emit(t, bad(3), bad(3), bad(3));
  t.feed.disconnect();
  emit(t, bar(3, 11), bar(6)); // the update is fine, the newer bar would hide a gap
  await tick(60);
  expect(t.loader.bars.at(-1)).toEqual(bar(3, 11));
  expect(t.count('bars latest')).toBe(1);
  expect(t.states.at(-1)).toEqual(stale);
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual(times(1, 6));
  expect(t.states.at(-1)).toEqual(live);
});

test('rejected bars of a new listing are reported once, and the first good one loads the others', async () => {
  const t = await loaded([], range(1, 5));
  for (let i = 0; i < 9; i++) {
    emit(t, bad(4));
  }
  expect(t.states.at(-1)).toEqual({ kind: 'empty' });
  expect(t.errors).toHaveLength(3);
  emit(t, bar(5));
  await tick(1);
  expect(t.times()).toEqual(times(1, 5));
  expect(t.states.at(-1)).toEqual(live);
});

test.each([
  [2, false],
  [3, false],
  [3, true], // the good bar waits for its repair
])('a switch after %i rejected bars starts from nothing, with a good one after them: %s', async (count, good) => {
  const t = await loaded([bar(1), bar(3)], range(7, 8), range(8, 9));
  for (let i = 0; i < count; i++) {
    emit(t, { ...bar(2), volume: i, close: bar(2).close + i / 1000 });
  }
  if (good) {
    emit(t, bar(4));
  }
  t.loader.load('MSFT', '1m');
  expect(vi.getTimerCount()).toBe(1); // the time limit of its own first request
  await flush();
  t.errors.length = 0;
  emit(t, bad(8));
  expect(t.states.at(-1)).toEqual(live);
  emit(t, bad(8), bad(8));
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors).toHaveLength(3);
  expect(t.errors.at(-1)!.message).toContain('3 live bars in a row');
  t.feed.reconnect();
  await tick(1);
  expect(t.feed.calls.at(-1)).toBe('bars latest'); // not back to the bars of the old symbol
  expect(t.states.at(-1)).toEqual(live);
});

test('a failed request is repeated once, also when bars were rejected meanwhile', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise, range(3, 7));
  t.feed.reconnect();
  emit(t, bad(5), bad(5), bad(6), bar(7));
  page.reject(new Error('down'));
  await tick(1); // the retry sees everything that was lost
  expect(t.times()).toEqual(times(1, 7));
  expect(t.states.at(-1)).toEqual(live);
  await tick(60);
  expect(t.count('bars latest')).toBe(3);
});

test('a datafeed that sends its last bars again and again stays live', async () => {
  const t = await loaded(range(1, 9));
  emit(t, bar(9));
  for (let i = 9; i < 40; i++) {
    emit(t, ...range(i - 5, i + 1));
  }
  await tick(60);
  expect(t.times()).toEqual(times(1, 40));
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
  expect(t.errors).toEqual([]);
  expect(t.count('bars latest')).toBe(1);
});

test.each([false, true])(
  'the repair goes back to before a bar from the future, over a disconnect: %s',
  async (down) => {
    const t = await loaded(range(1, 5));
    emit(t, bar(5), bar(50));
    for (let i = 6; i < 50; i++) {
      emit(t, bar(i));
    }
    expect(t.states.at(-1)).toEqual(stale);
    t.onBars.mockClear();
    t.feed.getBars = async ({ before = 52 }: { before?: number }) => range(Math.max(1, before - 10), before - 1);
    if (down) {
      t.feed.disconnect();
      emit(t, bar(50), bar(50));
      t.feed.reconnect();
    }
    emit(t, bar(51));
    await tick(1);
    expect(t.times()).toEqual(times(1, 51));
    expect(t.onBars).toHaveBeenLastCalledWith(1); // 51: a view that is scrolled back stays still. 6 to 49 are there already.
    expect(t.states.at(-1)).toEqual(live);

    const getBars = vi.spyOn(t.feed, 'getBars');
    t.feed.reconnect();
    await flush();
    expect(getBars).toHaveBeenCalledTimes(1); // the hole is closed
  },
);

test('rejected bars inside subscribeBars do not flash not live twice', async () => {
  const t = setup(range(1, 3));
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    for (let i = 0; i < 3; i++) {
      handlers.onBar(bad(3));
    }
    return () => {};
  });
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states).toEqual([{ kind: 'loading' }, stale]);
});

test.each(['destroy', 'load'] as const)('%s() in the not-live handler silences the report', async (action) => {
  const feed = new FakeDatafeed();
  feed.pages = [range(1, 3), range(1, 3)];
  const onError = vi.fn();
  const loader: Loader = new Loader(feed, {
    onBars: () => {},
    onState: (state) => {
      if (state.kind !== 'ready' || state.live) {
        return;
      }
      if (action === 'destroy') {
        loader.destroy();
      } else {
        loader.load('MSFT', '1m');
      }
    },
    onError,
  });
  loader.load('AAPL', '1m');
  await flush();
  for (let i = 0; i < 3; i++) {
    feed.emit(bar(2, 90 + i));
  }
  await flush();
  expect(feed.calls).toContain('unsubscribe');
  expect(onError).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(action === 'load' ? 1 : 0); // that of the new subscription
});

test('an older bar that is sent again and again counts once, also when the history has other values', async () => {
  const t = await loaded(range(1, 5), range(1, 5));
  for (let i = 0; i < 20; i++) {
    emit(t, bar(2, 7), bar(3, 7), bar(4, 7), bar(5, i));
  }
  await tick(1);
  t.states.length = 0;
  for (let i = 0; i < 20; i++) {
    emit(t, bar(2, 7), bar(3, 7), bar(4, 7), bar(5, i));
  }
  expect(t.states).toEqual([]);
  expect(t.errors).toHaveLength(1);
});

test('rejected bars that come once in a while never make the wait longer', async () => {
  const t = await loaded(range(1, 3), ...Array.from({ length: 6 }, () => range(1, 3)));
  for (let i = 0; i < 6; i++) {
    emit(t, bad(3), bad(3), bad(3), bar(3, i));
    await tick(1);
    expect(t.states.at(-1)).toEqual(live);
    await tick(60);
  }
});

test('corrections of loaded bars leave no hole, so the newest page is enough', async () => {
  const t = await loaded(range(1, 12), range(10, 12));
  emit(t, bar(12), bar(2, 7), bar(3, 7), bar(4, 7), bar(12, 8));
  await tick(1);
  expect(t.states.at(-1)).toEqual(live);
  expect(t.feed.calls.at(-1)).toBe('bars latest');
});

test('older bars that are missing in the chart leave a hole, and the repair goes back to it', async () => {
  const t = await loaded([...range(1, 5), ...range(9, 12)], range(10, 12), range(1, 9));
  emit(t, bar(12), bar(6), bar(7), bar(8), bar(12, 8));
  await tick(1);
  expect(t.times()).toEqual(times(1, 12));
  expect(t.states.at(-1)).toEqual(live);
});
