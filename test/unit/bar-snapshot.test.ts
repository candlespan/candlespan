import { expect, test } from 'vitest';
import { BarSnapshot, highestOf } from '../../src/bar-snapshot.ts';
import { applyLiveBar } from '../../src/data/bars.ts';
import type { Bar } from '../../src/types.ts';
import { bar } from '../helpers/bars.ts';

test('one copy per change', () => {
  const snapshot = new BarSnapshot();
  const list = [bar(1), bar(2)];
  const first = snapshot.read(list);
  expect(first).toEqual(list);
  expect(snapshot.read(list)).toBe(first);

  // As the loader does it: the list changes in place.
  applyLiveBar(list, bar(2, 11));
  applyLiveBar(list, bar(3));
  expect(snapshot.read(list)).toBe(first);
  snapshot.invalidate();
  const second = snapshot.read(list);
  expect(second.map(({ time, close }) => [time, close])).toEqual([
    [1, 10],
    [2, 11],
    [3, 10],
  ]);
  expect(snapshot.read(list)).toBe(second);
  // Who still has the first one sees what it was given.
  expect(first.map(({ time, close }) => [time, close])).toEqual([
    [1, 10],
    [2, 10],
  ]);
});

test('another list is never answered with the copy of the old one', () => {
  const snapshot = new BarSnapshot();
  snapshot.read([bar(1)]);
  expect(snapshot.read([bar(5)])[0]!.time).toBe(5);
  expect(snapshot.read([])).toEqual([]);
});

test('sort() and push() throw, and the list of the loader stays usable', () => {
  const list = [bar(1), bar(2)];
  const snapshot = new BarSnapshot();
  for (let round = 0; round < 2; round++) {
    const copy = snapshot.read(list) as Bar[];
    expect(() => copy.sort((a, b) => b.time - a.time)).toThrow(TypeError);
    expect(() => copy.push(bar(9))).toThrow(TypeError);
    // A new bar at the end, and an older page in front of it.
    list.push(bar(3 + round));
    list.unshift(bar(0 - round));
    snapshot.invalidate();
  }
  expect(list.map(({ time }) => time)).toEqual([-1, 0, 1, 2, 3, 4]);
});

test('it says which bars are those of the copy before', () => {
  const snapshot = new BarSnapshot();
  const list = [bar(1), bar(2), bar(3)];
  const read = (bars: readonly Bar[], ...changes: (number | undefined)[]) => {
    for (const from of changes) {
      snapshot.invalidate(from);
    }
    snapshot.read(bars);
    return snapshot.changedFrom;
  };
  // The first one, the earliest of several changes, and one of which nobody says where it is.
  expect([read(list), read(list, 2), read(list, 1, 2), read(list, 2, undefined, 2)]).toEqual([0, 2, 1, 0]);
  // Another list, whatever is said of it.
  expect([read(list, 2), read([...list], 2), read(list, 2)]).toEqual([2, 0, 0]);
});

test('the highest price is right after a new price, a new bar, a corrected bar and another list', () => {
  const snapshot = new BarSnapshot();
  const list = [bar(1, 10), bar(2, 50), bar(3, 10)];
  const highest = (bars: readonly Bar[] = list) => highestOf(snapshot.read(bars));
  const change = (from: number, value: Bar) => {
    list[from] = value;
    snapshot.invalidate(from);
  };
  const { high } = bar(0, 50);
  expect(highest()).toBe(high);
  change(2, bar(3, 60));
  expect(highest()).toBe(bar(0, 60).high);
  change(3, bar(4, 10));
  expect(highest()).toBe(bar(0, 60).high);
  // Corrections of closed bars, to a higher price and to a lower one.
  change(0, bar(1, 90));
  expect(highest()).toBe(bar(0, 90).high);
  change(0, bar(1, 10));
  expect(highest()).toBe(bar(0, 60).high);
  // Another list with the same first bar.
  expect(highest(list.slice(0, 2))).toBe(high);
  // And lists of one bar.
  expect([highest([bar(1, 80)]), highest([bar(1, 20)])]).toEqual([bar(0, 80).high, bar(0, 20).high]);
});
