import { expect, test } from 'vitest';
import { drawnY } from '../../../src/scale/drawn-y.ts';

test('the height, or just below the pane', () => {
  const linear = { height: 100, y: (price: number) => 100 - price };
  // Also outside of the pane: a price that has a height keeps it.
  expect([20, 0, -20, 130].map((price) => drawnY(linear, price))).toEqual([80, 100, 120, -30]);
  const logarithmic = { height: 100, y: (price: number) => (price > 0 ? 50 : NaN) };
  expect([5, 0, -37.63].map((price) => drawnY(logarithmic, price))).toEqual([50, 101, 101]);
});
