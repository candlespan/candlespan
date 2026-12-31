import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, range, tick } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const times = (from: number, to: number) => range(from, to).map((each) => each.time);

test('the oldest bars go, the chart hears of it, and they load again on demand', async () => {
  const t = await loaded(range(1, 10), range(1, 4));
  t.onBars.mockClear();
  t.loader.dropOldest(4);
  expect([t.times(), t.onBars.mock.calls, t.loader.complete, t.states.at(-1)]).toEqual([
    times(5, 10),
    [[0]],
    false,
    live,
  ]);
  t.loader.needOlder();
  await flush();
  expect(t.feed.calls.at(-1)).toBe('bars before 5');
  expect(t.times()).toEqual(times(1, 10));
});

test('a history that has ended keeps its first bar, because values are counted from it', async () => {
  const t = await loaded(range(1, 10), []);
  t.loader.needOlder();
  await flush();
  t.loader.dropOldest(4);
  expect([t.times(), t.loader.complete]).toEqual([times(1, 10), true]);
});

test('more than there are, for example because a layer has changed the symbol: nothing goes', async () => {
  const t = await loaded(range(1, 10));
  t.loader.dropOldest(10);
  expect(t.times()).toEqual(times(1, 10));
  t.loader.load('MSFT', '1m');
  expect(() => t.loader.dropOldest(4)).not.toThrow();
});

test('nothing goes while history is asked, or after the end', async () => {
  const t = await loaded(range(1, 10), deferred().promise, deferred().promise);
  t.loader.needOlder();
  t.loader.dropOldest(4);
  expect(t.times()).toEqual(times(1, 10));
  t.feed.reconnect();
  t.loader.dropOldest(4);
  t.loader.destroy();
  t.loader.dropOldest(4);
  expect(t.times()).toEqual(times(1, 10));
});

test('a datafeed that has forgotten what was let go is not asked again, and its first bar is not the first of all', async () => {
  const t = await loaded(range(1, 10), []);
  t.loader.dropOldest(4);
  t.loader.needOlder();
  await flush();
  expect(t.loader.complete).toBe(false);
  const { length } = t.feed.calls;
  t.loader.needOlder();
  expect(t.feed.calls).toHaveLength(length);
});

test('a hole in what was let go is forgotten, so the next gap needs one page', async () => {
  const M = 60_000;
  const minutes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => bar((from + i) * M));
  const t = await loaded(minutes(1, 10));
  t.feed.getBars = async () => minutes(1, 10);
  t.feed.emit(bar(14 * M));
  await tick(7);
  for (let i = 15; i < 20; i++) {
    t.feed.emit(bar(i * M));
  }
  t.loader.dropOldest(11);
  expect(t.times()[0]).toBe(15 * M);
  const getBars = vi.spyOn(t.feed, 'getBars').mockImplementation(async () => minutes(17, 20));
  t.feed.reconnect();
  await flush();
  expect([getBars.mock.calls.length, t.times().length, t.states.at(-1)]).toEqual([1, 6, live]);
});
