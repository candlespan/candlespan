import { expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import {
  averageKnown,
  deviation,
  exponentialAverage,
  highest,
  lowest,
  pricesOf,
  relativeStrength,
  simpleAverage,
  trueRange,
  weightedAverage,
  wilderAverage,
} from '../../../src/indicators/math.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';

const { NaN: none } = Number;
const bars = barsOf(Array.from({ length: 40 }, (_, i) => 100 + 5 * Math.sin(i)));
const closes = pricesOf(bars, 'close');

test('the numbers are those of our own indicators', () => {
  const { sma, ema, wma, rsi } = entry;
  const of = (indicator: entry.Indicator<string, any>, plot = 'value') =>
    Array.from(
      (
        indicator.calculate(bars, { length: 7, color: '#112233', width: 1 }, about()) as Record<
          string,
          ArrayLike<number>
        >
      )[plot]!,
    );
  expect(simpleAverage(closes, 7)).toEqual(of(sma));
  expect(exponentialAverage(closes, 7)).toEqual(of(ema));
  expect(weightedAverage(closes, 7)).toEqual(of(wma));
  expect(relativeStrength(closes, 7, true)).toEqual(of(rsi));
});

test('windows and ranges: one number per value, NaN until the window is full', () => {
  expect(highest([1, 3, 2, 1], 2)).toEqual([none, 3, 3, 2]);
  expect(lowest([1, 3, 2, 1], 2)).toEqual([none, 1, 2, 1]);
  expect(deviation([1, 3, 3], 2, simpleAverage([1, 3, 3], 2))).toEqual([none, 1, 0]);
  expect(wilderAverage([1, 3, 6], 2)).toEqual([none, 2, 4]);
  expect(
    trueRange([
      { time: 0, open: 1, high: 3, low: 1, close: 1 },
      { time: 1, open: 5, high: 6, low: 5, close: 5 },
    ]),
  ).toEqual([2, 5]);
  expect(averageKnown([none, 1, none, 3, 5], (known) => simpleAverage(known, 2))).toEqual([none, none, none, 2, 4]);
});

test('pricesOf has a price for each name that an input can have', () => {
  const one = [{ time: 0, open: 1, high: 8, low: 2, close: 5 }];
  const names = ['open', 'high', 'low', 'close', 'median', 'typical', 'mean'] as const;
  expect(names.map((name) => pricesOf(one, name)[0])).toEqual([1, 8, 2, 5, 5, 5, 4]);
});

test('builtIn has every indicator that this entry point exports, each once', () => {
  const ours = Object.values(entry).filter((each) => typeof each === 'object' && 'calculate' in each);
  expect(ours.length).toBeGreaterThan(20);
  expect(entry.builtIn).toHaveLength(ours.length);
  expect(new Set<unknown>(entry.builtIn)).toEqual(new Set(ours));
  expect(entry.indicators({ available: entry.builtIn, controls: false }).name).toBe('indicators');
});
