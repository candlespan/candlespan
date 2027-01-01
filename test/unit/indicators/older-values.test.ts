import { expect, test } from 'vitest';
import { changedByOlder } from '../../../src/indicators/older-values.ts';
import { generateBars } from '../../helpers/bars.ts';

const bars = generateBars(150);
/** An answer over the newest `count` bars, whose values are 100 but for some of its bars. */
const answered = (count: number, other: Record<number, number> = {}, warmup = 0) => {
  const value = new Float64Array(count).fill(100);
  for (const [i, one] of Object.entries(other)) {
    value[Number(i)] = one;
  }
  return { bars: bars.slice(-count), complete: false, warmup, values: { value } };
};

test('50 bars in front: 0.005 % off is the same, 0.02 % off or gone is another value', () => {
  const now = (value: number) => changedByOlder(answered(100), answered(150, { 90: value }));
  expect([100, 100.005, 100.02, NaN].map(now)).toEqual([false, false, true, true]);
});

test('one line of two is enough', () => {
  const two = (count: number, other: Record<number, number> = {}) => ({
    ...answered(count),
    values: { ...answered(count).values, second: answered(count, other).values.value },
  });
  expect(changedByOlder(two(100), two(150, { 90: 5 }))).toBe(true);
});

test('no change: a value that was hidden, one that is hidden now, the open bar, and without older bars', () => {
  expect(changedByOlder(answered(100, {}, 41), answered(150, { 90: 5 }))).toBe(false);
  expect(changedByOlder(answered(100), answered(150, { 90: 5 }, 91))).toBe(false);
  expect(changedByOlder(answered(100), answered(150, { 149: 5 }))).toBe(false);
  expect(changedByOlder(answered(100), answered(100, { 90: 5 }))).toBe(false);
});
