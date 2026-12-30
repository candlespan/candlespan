import { describe, expect, test } from 'vitest';
import { exponentialAverage, simpleAverage } from '../../../src/indicators/averages.ts';
import { ema, sma } from '../../../src/script/averages.ts';
import { randomSource } from '../../helpers/markets.ts';

const random = randomSource(7);
let price = 100;
const closes = Array.from({ length: 1000 }, () => (price += random() - 0.5));

describe.each([
  { name: 'sma', make: sma, ours: simpleAverage },
  { name: 'ema', make: ema, ours: exponentialAverage },
])('$name', ({ make, ours }) => {
  test.each([1, 2, 20, 200])('gives the bits of our indicator, length %i', (length) => {
    const expected = ours(closes, length);
    const values = closes.map(make(length));
    expect(values.findIndex((value, i) => !Object.is(value, expected[i]))).toBe(-1);
    expect(values.filter(Number.isNaN)).toHaveLength(length - 1);
  });

  test('NaN at bars 3 and 4: NaN there, and the others as if these two were not in the list', () => {
    const values = [...closes.slice(0, 3), NaN, NaN, ...closes.slice(3)].map(make(5));
    expect(values.splice(3, 2)).toEqual([NaN, NaN]);
    expect(values).toEqual(closes.map(make(5)));
  });

  test('a length of a thousand million takes no memory', () => {
    const next = make(1e9);
    expect(closes.map((close) => next(close)).every(Number.isNaN)).toBe(true);
  });
});

test('a price that does not move gives exactly that price', () => {
  for (const length of [1, 3, 20]) {
    expect(
      new Set(
        Array(100)
          .fill(0.1)
          .map(sma(length))
          .slice(length - 1),
      ),
    ).toEqual(new Set([0.1]));
    expect(
      new Set(
        Array(100)
          .fill(0.1)
          .map(ema(length))
          .slice(length - 1),
      ),
    ).toEqual(new Set([0.1]));
  }
});
