import { expect, test } from 'vitest';
import { isSamePrice, onLevel } from '../../../src/alerts/crossing.ts';

test('every price that is counted in ticks is the one that is written, however large it is', () => {
  for (const [tickSize, decimals] of [
    [0.01, 2],
    [0.05, 2],
    [0.0001, 4],
    [1e-8, 8],
    [0.25, 2],
  ] as const) {
    for (const from of [1, 5700, 1e7, 1e11]) {
      for (let count = from; count < from + 300; count++) {
        const written = Number((count * tickSize).toFixed(decimals));
        for (const sign of [1, -1]) {
          expect(onLevel(sign * count * tickSize, sign * written, tickSize)).toBe(sign * written);
        }
      }
    }
  }
});

test('at 1e9 the float error of a price is more than a millionth of a tick of 0.01', () => {
  const [counted, written] = [100_000_000_017 * 0.01, 1_000_000_000.17];
  expect(Math.abs(counted - written)).toBeGreaterThan(0.01 * 1e-6);
  expect(isSamePrice(counted, written, 0.01)).toBe(true);
  // Still far less than a tick.
  expect(isSamePrice(written + 0.00001, written, 0.01)).toBe(false);
});

test('the next tick is another price, also where a number has hardly any digits left for it', () => {
  for (const [price, tickSize] of [
    [100_000_000, 5e-8],
    [50_000_000, 1e-8],
  ] as const) {
    for (const next of [price + tickSize, price - tickSize]) {
      expect(next).not.toBe(price);
      expect(isSamePrice(next, price, tickSize)).toBe(false);
    }
  }
});

test('a price after a split that is finer than the tick stays as it is', () => {
  for (const finer of [0.5701, 0.57 + 2e-8, 0.57 - 2e-8]) {
    expect(isSamePrice(finer, 0.57, 0.01)).toBe(false);
    expect(onLevel(finer, 0.57, 0.01)).toBe(finer);
  }
  expect(isSamePrice(0.57 + 9e-9, 0.57, 0.01)).toBe(true);
});
