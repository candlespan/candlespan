import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, range, stale } from '../../helpers/loader-setup.ts';
import { feedOf, setup } from '../../helpers/switching-setup.ts';

const closed = (time: number, close?: number): Bar => ({ ...bar(time, close), closed: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('a page of history with a closed that is no boolean is refused as a whole', async () => {
  const t = await loaded([bar(1), { ...bar(2), closed: 'yes' as never }]);
  expect(t.errors.map(({ code, message }) => [code, message])).toEqual([
    ['invalid-data', 'bar 1: closed must be true or false, got string yes'],
  ]);
  expect(t.loader.bars).toEqual([]);
});

test('a live bar that only says that it is closed: onBars(0) once, and the list has it', async () => {
  const t = await loaded(range(1, 3));
  t.feed.emit(bar(3));
  t.onBars.mockClear();
  t.feed.emit(closed(3));
  expect(t.onBars.mock.calls).toEqual([[0, 2]]);
  expect(t.loader.bars).toStrictEqual([bar(1), bar(2), closed(3)]);
});

test('a reconnect whose page lacks the field: closed stays, and no bar is loaded again', async () => {
  const t = await loaded(range(1, 3), range(1, 3));
  t.feed.emit(closed(3));
  t.feed.disconnect();
  t.feed.reconnect();
  await flush();
  expect(t.loader.bars).toStrictEqual([bar(1), bar(2), closed(3)]);
  expect(t.feed.calls).toEqual(['resolve AAPL', 'bars latest', 'subscribe', 'bars latest']);
});

test.each([
  ['the same prices: it stays closed', bar(4), closed(4)],
  ['another price: the page is fresher', bar(4, 11), bar(4, 11)],
])('a bar that closes while a repair runs, which then starts over. %s', async (_, page, shown) => {
  const t = await loaded(range(1, 3), deferred().promise, [...range(1, 3), page]);
  t.feed.reconnect();
  t.feed.emit(closed(4));
  t.feed.reconnect();
  await flush();
  expect(t.loader.bars).toStrictEqual([...range(1, 3), shown]);
});

test('a page that says which bars are closed is not taken for rewritten history', async () => {
  const t = await loaded(range(1, 5), [closed(3), closed(4), closed(5)]);
  t.feed.reconnect();
  await flush();
  expect(t.loader.bars).toStrictEqual([bar(1), bar(2), closed(3), closed(4), closed(5)]);
});

test('the bar before the newest one is sent once more as closed: it has the field, no warning, no error, still live', async () => {
  const t = await loaded(range(1, 3));
  for (const time of [3, 4, 5, 6]) {
    t.feed.emit({ ...bar(time), volume: 5 });
  }
  t.onBars.mockClear();
  for (const time of [3, 4, 5]) {
    t.feed.emit({ ...closed(time), volume: 5 });
  }
  expect(t.onBars.mock.calls).toEqual([[0], [0], [0]]);
  expect(t.loader.bars.map((each) => each.closed)).toEqual([undefined, undefined, true, true, true, undefined]);
  t.feed.emit({ ...closed(5), volume: 5 }); // with every update, as some datafeeds do
  expect(t.onBars).toHaveBeenCalledTimes(3);
  expect(console.warn).not.toHaveBeenCalled();
  expect(t.errors).toEqual([]);
  expect(t.states.at(-1)).toEqual(live);
});

test('a late bar without the field is worth the warning still', async () => {
  const t = await loaded(range(1, 3));
  for (const time of [3, 4, 3]) {
    t.feed.emit(bar(time));
  }
  expect(console.warn).toHaveBeenCalledTimes(1);
});

test('a late bar that is closed at another price or volume counts as before', async () => {
  const t = await loaded(range(1, 3));
  for (const time of [3, 4, 5, 6]) {
    t.feed.emit(bar(time));
  }
  t.feed.emit({ ...closed(3), volume: 5 });
  expect(console.warn).toHaveBeenCalledTimes(1);
  expect(t.loader.bars[2]).toStrictEqual({ ...closed(3), volume: 5 });
  for (const time of [3, 4, 5]) {
    t.feed.emit(closed(time, 11));
  }
  expect(t.states.at(-1)).toEqual(stale);
});

const traded = { ...bar(4), volume: 100 };

test.each([
  ['the same prices: it is closed', bar(4), closed(4)],
  ['another price: the page stays', bar(4, 12), bar(4, 12)],
  ['another volume: the page stays', traded, traded],
  ['another price, and closed: the page stays', closed(4, 12), closed(4, 12)],
])(
  'a bar comes once more, now as closed, and a page is fresher than its prices. It has %s',
  async (_, inPage, shown) => {
    for (const sent of ['after the repair', 'during it', 'before it starts over']) {
      const page = deferred();
      const over = sent === 'before it starts over';
      const t = await loaded(range(1, 3), ...(over ? [deferred().promise] : []), page.promise);
      for (const time of [3, 4, 5]) {
        t.feed.emit(bar(time));
      }
      t.feed.reconnect();
      if (sent !== 'after the repair') {
        t.feed.emit(closed(4));
      }
      if (over) {
        t.feed.reconnect();
      }
      page.resolve([bar(3), inPage, bar(5)]);
      await flush();
      if (sent === 'after the repair') {
        t.feed.emit(closed(4));
      }
      expect(t.loader.bars, sent).toStrictEqual([bar(1), bar(2), bar(3), shown, bar(5)]);
    }
  },
);

test('the page of a repair wins over a bar that came during it and then once more as closed', async () => {
  const page = deferred();
  const t = await loaded(range(1, 3), page.promise);
  t.feed.reconnect();
  for (const each of [bar(4), bar(5), closed(4)]) {
    t.feed.emit(each);
  }
  page.resolve([bar(3), bar(4, 12), bar(5)]);
  await flush();
  expect(t.loader.bars).toStrictEqual([bar(1), bar(2), bar(3), bar(4, 12), bar(5)]);
});

test('the old prices of a closed bar come once more without the field: nothing changes', async () => {
  const t = await loaded(range(1, 3), [bar(3), closed(4, 12), bar(5)]);
  for (const each of [bar(3), closed(4), bar(5)]) {
    t.feed.emit(each);
  }
  t.feed.reconnect();
  await flush();
  t.onBars.mockClear();
  for (const each of [bar(4), closed(4), bar(4)]) {
    t.feed.emit(each);
  }
  expect(t.loader.bars).toStrictEqual([bar(1), bar(2), bar(3), closed(4, 12), bar(5)]);
  expect(t.onBars).not.toHaveBeenCalled();
});

test('a repair that replaces the list: what the new page does not say is not known', async () => {
  for (const last of [bar(9), closed(9)]) {
    // Other prices of the older bars: history was rewritten.
    const t = await loaded([bar(7), bar(8), closed(9)], [bar(7, 11), bar(8, 11), last]);
    t.feed.reconnect();
    await flush();
    expect(t.loader.bars).toStrictEqual([bar(7, 11), bar(8, 11), last]);
  }
});

test('reload(): what the new page does not say is not known', async () => {
  for (const last of [bar(3), closed(3)]) {
    const t = setup(feedOf('AAPL', [bar(2), closed(3)], [bar(2), last]));
    t.loader.load('AAPL', '1m');
    await flush();
    expect(t.loader.bars).toStrictEqual([bar(2), closed(3)]);
    t.loader.reload();
    await flush();
    expect(t.loader.bars).toStrictEqual([bar(2), last]);
  }
});
