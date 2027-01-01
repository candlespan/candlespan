import { expect, test } from 'vitest';
import { Series } from '../../../src/sandbox/series.ts';
import { columnsOf } from '../../../src/scripts/tape.ts';
import { bar } from '../../helpers/bars.ts';

const bars = Array.from({ length: 5 }, (_, i) => ({ ...bar(i * 60_000, 100 + i), volume: i }));
const market = { symbol: 'ACME', tickSize: 0.01, timezone: 'America/New_York', interval: '1m' };
const order = (from: number, all = bars, closed = false) => ({ from, columns: columnsOf(all, from), closed, market });
const values = (...value: number[]) => ({ value: Float64Array.from(value) });

function filled() {
  const series = new Series();
  series.take(order(0));
  return series;
}

test('all bars, and only the last one is open, if the order does not say that it is closed', () => {
  const series = new Series();
  expect(series.length).toBe(0);
  const taken = series.take(order(0));
  expect(taken.map(({ time, close, volume, closed }) => [time, close, volume, closed])).toEqual(
    bars.map(({ time, close, volume }, i) => [time, close, volume, i < 4]),
  );
  const next = series.take(order(4, [...bars, { ...bar(300_000, 7), volume: 0 }], true));
  expect(next.map(({ closed }) => closed)).toEqual([true, true, true, true, true, true]);
  // The others are the same objects.
  expect(next.slice(0, 4).every((each, i) => each === taken[i])).toBe(true);
  expect([series.take(order(2, bars.slice(0, 2))).length, series.length]).toEqual([2, 2]);
});

test('another value at a closed bar is seen, at the newest one it may be another', () => {
  const series = filled();
  expect(series.same('a', values(1, 2, 3, 4, 5))).toBe(true);
  expect(series.same('a', values(1, 2, 3, 4, 9))).toBe(true);
  expect(series.same('a', values(1, 2, 3, 8, 9))).toBe(false);
});

test('from: 3 compares below 3 only, also for an answer from two orders before. from: 0 forgets the answers', () => {
  const [near, far, all] = [filled(), filled(), filled()];
  for (const each of [near, far, all]) {
    each.same('a', values(1, 2, 3, 4, 5));
  }
  near.take(order(3));
  expect(near.same('a', values(1, 2, 3, 0, 0))).toBe(true);
  far.take(order(3));
  far.take(order(5));
  expect(far.same('a', values(1, 2, 0, 4, 5))).toBe(false);
  all.take(order(0));
  expect(all.same('a', values(0, 0, 0, 0, 0))).toBe(true);
});

test('the fifth set: the first one goes, and one that is used again stays', () => {
  const series = filled();
  for (const key of ['a', 'b', 'c', 'd', 'a', 'e']) {
    series.same(key, values(1, 1, 1, 1, 1));
  }
  const other = values(2, 2, 2, 2, 2);
  expect(['c', 'a'].map((key) => series.same(key, other))).toEqual([false, false]);
  expect(series.same('b', other)).toBe(true);
});

test('a day begins where the bar before says it, also if that one came with an order before', () => {
  // Midnight in New York is at bar 3.
  const midnight = Date.UTC(2026, 11, 25, 5);
  const days = Array.from({ length: 6 }, (_, i) => ({ ...bar(midnight + (i - 3) * 60_000), volume: 0 }));
  const series = new Series();
  const newDays = (from: number, all: typeof days) => series.take(order(from, all)).map(({ newDay }) => newDay);
  expect(newDays(0, days.slice(0, 4))).toEqual([true, false, false, true]);
  expect(newDays(3, days)).toEqual([true, false, false, true, false, false]);
  expect(series.take(order(5, days))[5]).toMatchObject({ date: '2026-12-25', hour: 0, minute: 2, weekday: 5 });
});
