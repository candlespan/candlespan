import { expect, test } from 'vitest';
import { countRows, levelsIn, profileOf, tickAt } from '../../../../src/indicators/volume-studies/profile.ts';
import type { Bar } from '../../../../src/types.ts';
import { slowRows } from '../../../helpers/slow-profile.ts';
import { numbers } from '../../../helpers/numbers.ts';

const at = (low: number, high: number, volume?: number, time = 0): Bar => ({
  time,
  open: low,
  high,
  low,
  close: high,
  ...(volume !== undefined && { volume }),
});
const rowsOf = (bars: readonly Bar[], tickSize = 1, rows = 48) => [
  ...countRows(bars, 0, bars.length - 1, tickSize, rows)!.amounts(),
];

test('the volume of a bar is spread evenly over its ticks, and a flat bar has all of it at one', () => {
  expect(rowsOf([at(10, 12, 9)])).toEqual([3, 3, 3]);
  expect(rowsOf([at(10, 12, 9), at(11, 11, 4)])).toEqual([3, 7, 3]);
});

test('rows begin at the lowest price, take whole ticks, and the last one can be shorter', () => {
  const counted = countRows([at(10, 11, 10)], 0, 0, 0.25, 3)!;
  expect(profileOf(counted, 0.25, 70).rows).toEqual([
    { low: 10, high: 10.25, volume: 4 },
    { low: 10.5, high: 10.75, volume: 4 },
    { low: 11, high: 11, volume: 2 },
  ]);
});

test('a price goes to the nearest tick, a half up, also where the division has a float error', () => {
  expect([0.285, 1.005, 0.284999, -0.005, 0.29].map((price) => tickAt(price, 0.01))).toEqual([29, 101, 28, 0, 29]);
  expect(tickAt(1e300, 0.01)).toBeNaN();
});

test('rows without volume stay, also those that a float error would fill', () => {
  const rows = rowsOf([at(1, 7, 0.1), at(20, 30, 0.7), at(3, 5, 0.2)], 1, 200);
  expect(rows.slice(7, 19)).toEqual(Array(12).fill(0));
});

test.each([
  ['a tie goes to the lower price', [2, 2, 4, 2, 0], 80, [2, 0, 2]],
  ['rows without volume on the way are in', [3, 0, 4, 0, 3], 70, [2, 0, 2]],
  ['the middle one of equal rows, and of two of them the lower', [4, 4, 4, 4], 70, [1, 0, 2]],
  ['all of it', [1, 2, 3], 100, [2, 0, 2]],
  ['a sum that a float error keeps below the share', [0.1, 0.2, 0.7], 90, [2, 1, 2]],
  ['nothing was traded', [0, 0], 70, null],
])('point and area: %s', (_, rows, share, levels) => {
  expect(levelsIn(rows, share)).toEqual(levels && { point: levels[0], low: levels[1], high: levels[2] });
});

test('a bar without a volume is not known: what is there is shown, and no point and no area', () => {
  const profile = (...volumes: (number | undefined)[]) => {
    const bars = volumes.map((volume) => at(10, 11, volume));
    return profileOf(countRows(bars, 0, bars.length - 1, 1, 48)!, 1, 70);
  };
  expect(profile(4, undefined, -1, NaN)).toMatchObject({ total: 4, bars: 4, covered: 1, point: null, area: null });
  expect(profile(4, 0)).toMatchObject({
    total: 4,
    bars: 2,
    covered: 2,
    point: { low: 10 },
    area: { low: 10, high: 11 },
  });
  expect(profile(0, 0)).toMatchObject({ total: 0, covered: 2, point: null, area: null });
});

test('no bars and prices beyond what can be counted have no rows', () => {
  expect(countRows([], 0, -1, 1, 48)).toBeNull();
  expect(countRows([at(1, 1e300, 1)], 0, 0, 1e-8, 48)).toBeNull();
});

test('by chance: the same as counting tick by tick', () => {
  const next = numbers(5);
  const whole = (most: number) => next(0, most - 1);
  for (let run = 0; run < 400; run++) {
    const tickSize = [1, 0.25, 0.01][whole(3)]!;
    const bars = Array.from({ length: 1 + whole(40) }, () => {
      const low = 100 + whole(300);
      const high = low + (whole(4) ? whole(60) : 0);
      return at(low * tickSize, high * tickSize, whole(8) ? next(0, 1e6) / 1e3 : undefined);
    });
    const from = whole(bars.length);
    const to = from + whole(bars.length - from);
    const rows = 2 + whole(70);
    const slow = slowRows(bars.slice(from, to + 1), tickSize, rows);
    const fast = [...countRows(bars, from, to, tickSize, rows)!.amounts()];
    expect(fast).toHaveLength(slow.length);
    fast.forEach((amount, i) => expect(amount).toBeCloseTo(slow[i]!, 6));
  }
});
