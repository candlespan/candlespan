import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, range, stale, tick } from '../../helpers/loader-setup.ts';

// Live bars that come after a newer one: they go to their place, and count as rejected, because they give no new price.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('the final state of a bar that arrives after the next one has opened is shown', async () => {
  const t = await loaded(range(1, 3));
  t.feed.emit(bar(3));
  for (let i = 4; i < 30; i++) {
    t.feed.emit(bar(i));
    t.feed.emit(bar(i - 1, 15));
    t.feed.emit(bar(i, 11));
  }
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
  expect(t.loader.bars.slice(2, -1).filter((b) => b.close !== 15)).toEqual([]);
  expect(t.onBars).toHaveBeenLastCalledWith(0, t.loader.bars.length - 1);
});

test('two new bars in the wrong order leave no hole, and a view that is scrolled back stays still', async () => {
  const t = await loaded(range(1, 3));
  for (const time of [3, 4, 6]) {
    t.feed.emit(bar(time));
  }
  t.onBars.mockClear();
  t.feed.emit(bar(5));
  expect(t.onBars.mock.calls).toEqual([[1, 0, [1, 2, 3, 4, 6].map((time) => bar(time))]]);
  t.feed.emit(bar(7));
  expect(t.states.at(-1)).toEqual(live);
  expect(t.times()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(t.count('bars latest')).toBe(1);
});

test('a correction of the volume alone', async () => {
  const t = await loaded(range(1, 3));
  for (const [time, volume] of [
    [3, 1],
    [4, 1],
    [3, 5],
    [3, 6],
  ] as const) {
    t.feed.emit({ ...bar(time), volume });
  }
  expect(t.loader.bars.slice(-2)).toEqual([
    { ...bar(3), volume: 6 },
    { ...bar(4), volume: 1 },
  ]);
  expect(t.errors).toEqual([]);
});

test('a late bar that repeats its prices with another volume does not count', async () => {
  const t = await loaded([bar(10), bar(20), bar(30)]);
  t.feed.emit(bar(30, 11));
  for (const volume of [1, 2, 3, 4]) {
    t.feed.emit({ ...bar(20, 7), volume });
  }
  expect(t.states.at(-1)).toEqual(live);
  expect(t.errors).toEqual([]);
});

test('late bars still count: the third in a row makes the chart not live', async () => {
  const t = await loaded(range(1, 3));
  for (const time of [3, 4, 5, 9]) {
    t.feed.emit(bar(time));
  }
  for (const time of [6, 7, 8]) {
    t.feed.emit(bar(time));
  }
  expect(t.times()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(t.states.at(-1)).toEqual(stale);
  expect(t.errors.map((error) => error.code)).toEqual(['invalid-data']);
});

test('a bar from before the first live one is dropped: nothing says that its time is right', async () => {
  const t = await loaded([bar(10), bar(20), bar(30)]);
  t.feed.emit(bar(25, 7));
  t.feed.emit(bar(30, 11));
  t.feed.emit(bar(25, 8));
  t.feed.emit(bar(20, 8));
  expect(t.loader.bars).toEqual([bar(10), bar(20), bar(30, 11)]);
});

test('a late bar during a repair wins over its page', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise);
  t.feed.emit(bar(3));
  t.feed.emit(bar(4));
  t.feed.reconnect();
  t.feed.emit(bar(5));
  t.feed.emit(bar(4, 15)); // the end of a bar that the page has half-finished
  t.feed.emit(bar(5, 11));
  page.resolve([bar(3), bar(4, 12), bar(5)]);
  await flush();
  expect(t.loader.bars.slice(-2)).toEqual([bar(4, 15), bar(5, 11)]);
  expect(t.states.at(-1)).toEqual(live);
});

test('a late bar from before the bars of a repair does not come back', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise, []);
  t.feed.emit(bar(3));
  t.feed.emit(bar(4));
  t.feed.reconnect();
  t.feed.emit(bar(3, 15));
  page.resolve(range(50, 52)); // never connected, so it replaces all loaded bars
  await flush();
  expect(t.times()).toEqual([50, 51, 52]);
});

test('a host that removes the chart when a late bar is reported', async () => {
  const t = await loaded(range(1, 3));
  for (const time of [3, 4, 9]) {
    t.feed.emit(bar(time));
  }
  t.react.onState = () => t.loader.destroy();
  t.onBars.mockClear();
  for (const time of [5, 6, 7]) {
    t.feed.emit(bar(time));
  }
  expect(t.onBars).toHaveBeenCalledTimes(2);
  await tick(60);
  expect(t.errors).toEqual([]);
});

/** Live for 290 bars. Then the history has another bar 201, so a reconnect leaves only its newest page of 100. */
async function replaced() {
  const t = await loaded(range(1, 10));
  for (let time = 10; time <= 300; time++) {
    t.feed.emit(bar(time));
  }
  t.feed.pages = [[bar(201, 11), ...range(202, 300)]];
  t.feed.reconnect();
  await flush();
  t.feed.emit(bar(300));
  expect([t.times()[0], t.states.at(-1)]).toEqual([201, live]);
  return t;
}

test('a correction of a bar from before the loaded ones leaves no hole when older bars load', async () => {
  const t = await replaced();
  t.feed.getBars = ({ before }: { before?: number }) => Promise.resolve(range(before! - 100, before! - 1));
  t.feed.emit(bar(150, 12));
  t.feed.emit(bar(301));
  t.loader.needOlder();
  await flush();
  expect(t.states.at(-1)).toEqual(live);
  expect(t.times()).toEqual(range(101, 301).map(({ time }) => time));
});

test('a correction of the oldest loaded bar is shown', async () => {
  const t = await replaced();
  t.feed.emit(bar(201, 12));
  expect(t.loader.bars[0]).toEqual(bar(201, 12));
});

test('a correction of a bar whose page is on its way does not come twice', async () => {
  const older = deferred();
  const t = await replaced();
  t.feed.pages = [older.promise];
  t.loader.needOlder();
  t.feed.emit(bar(150, 12));
  t.feed.emit(bar(301));
  older.resolve(range(101, 200));
  await flush();
  expect(t.times()).toEqual(range(101, 301).map(({ time }) => time));
});

test('a late bar while the first page of a new listing is on its way', async () => {
  const page = deferred();
  const t = await loaded([], page.promise);
  t.feed.reconnect();
  for (const time of [5, 6]) {
    t.feed.emit(bar(time));
  }
  t.feed.emit(bar(5, 12));
  page.resolve([]);
  await flush();
  expect(t.loader.bars).toEqual([bar(5, 12), bar(6)]);
});
