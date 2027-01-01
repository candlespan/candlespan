import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { flush, live, loaded, range } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// The modules get the bars themselves, in a frozen copy of the list. See BarSnapshot.
test('nobody can change a price, whichever way the bar came', async () => {
  const t = await loaded(range(5, 6), range(3, 4), range(5, 9));
  const closed = (time: number, close?: number) => ({ ...bar(time, close), closed: true });
  const steps: [string, () => void, number[]][] = [
    ['the first page', () => {}, [5, 6]],
    ['an older page', () => t.loader.needOlder(), [3, 4, 5, 6]],
    ['a live bar in place of the last one', () => t.feed.emit(bar(6, 11)), [3, 4, 5, 6]],
    ['a new live bar', () => t.feed.emit(closed(7)), [3, 4, 5, 6, 7]],
    ['the same once more without `closed`', () => t.feed.emit(bar(7)), [3, 4, 5, 6, 7]],
    ['a late bar', () => t.feed.emit(bar(6, 12)), [3, 4, 5, 6, 7]],
    ['a late bar that only closes', () => t.feed.emit(closed(6, 12)), [3, 4, 5, 6, 7]],
    [
      'the page of a repair, with live bars that waited for it',
      () => {
        t.feed.reconnect();
        t.feed.emit(bar(8, 13));
        t.feed.emit(bar(10));
      },
      [3, 4, 5, 6, 7, 8, 9, 10],
    ],
  ];
  for (const [name, act, times] of steps) {
    act();
    await flush();
    expect(t.times(), name).toEqual(times);
    for (const each of t.loader.bars) {
      expect(() => (each.close = 1), `${name}: ${each.time}`).toThrow(TypeError);
    }
  }
  expect(t.loader.bars[4]).toStrictEqual(closed(7));
  expect(t.states.at(-1)).toEqual(live);
});
