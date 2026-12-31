import { expect, test } from 'vitest';
import { LIBRARY } from '../../../src/run/library.ts';

// Worked out by hand. At bar 5 all prices are missing. A value twice in a row, a touch that goes back and one that goes through, two
// equal highs side by side.
const _ = NaN;
const T = true;
const F = false;
const close = [60, 72, 66, 84, _, 84, 78, 102, 96, 96];
const high = [61, 74, 68, 86, _, 88, 80, 104, 104, 98];
const low = [58, 64, 60, 66, _, 82, 76, 78, 94, 94];
const other = [66, 66, 66, 66, 66, 90, 78, 78, 96, 100];
const when = [F, T, F, F, T, F, F, T, F, F];
const bars = close.map((value, i) => [{ high: high[i], low: low[i], close: value }]);
const one = (values: readonly unknown[]) => values.map((value) => [value]);

const rows: [name: string, lengths: number[], given: unknown[][], expected: (number | boolean)[]][] = [
  ['sma', [3], one(close), [_, _, 66, 74, _, 78, 82, 88, 92, 98]],
  ['ema', [3], one(close), [_, _, 66, 75, _, 79.5, 78.75, 90.375, 93.1875, 94.59375]],
  ['wma', [3], one(close), [_, _, 67, 76, _, 81, 81, 91, 95, 97]],
  ['wilder', [4], one(close), [_, _, _, 70.5, _, 73.875, 74.90625, 81.6796875, 85.259765625, 87.94482421875]],
  ['sum', [3], one(close), [_, _, 198, 222, _, 234, 246, 264, 276, 294]],
  ['highest', [3], one(close), [_, _, 72, 84, _, 84, 84, 102, 102, 102]],
  ['lowest', [3], one(close), [_, _, 60, 66, _, 66, 78, 78, 78, 96]],
  ['deviation', [2], one(close), [_, 6, 3, 9, _, 0, 3, 12, 3, 0]],
  ['deviation', [3], one(close), [_, _, 24, 56, _, 72, 8, 104, 104, 8].map(Math.sqrt)],
  ['change', [], one(close), [_, 12, -6, 18, _, 0, -6, 24, -6, 0]],
  ['change', [2], one(close), [_, _, 6, 12, _, 18, -6, 18, 18, -6]],
  ['regression', [3], one(close), [_, _, 69, 80, _, 87, 79, 97, 101, 95]],
  ['total', [], one(close), [60, 132, 198, 282, _, 366, 444, 546, 642, 738]],
  ['rsi', [2], one(close), [_, _, 200 / 3, 800 / 9, _, 800 / 9, 800 / 17, 800 / 9, 7200 / 113, 7200 / 113]],
  ['rsi', [1], one(close), [_, 100, 0, 100, _, 50, 0, 100, 0, 50]],
  ['trueRange', [], bars, [3, 14, 12, 20, _, 6, 8, 26, 10, 4]],
  ['atr', [2], bars, [_, 8.5, 10.25, 15.125, _, 10.5625, 9.28125, 17.640625, 13.8203125, 8.91015625]],
  ['crosses', [], close.map((value, i) => [value, other[i]]), [F, T, F, F, F, T, F, T, F, T]],
  ['crossesAbove', [], close.map((value, i) => [value, other[i]]), [F, T, F, F, F, F, F, T, F, F]],
  ['crossesBelow', [], close.map((value, i) => [value, other[i]]), [F, F, F, F, F, T, F, F, F, T]],
  ['swingHigh', [1, 1], one(high), [_, _, 74, _, _, _, _, _, _, 104]],
  ['swingLow', [1, 1], one(low), [_, _, _, 60, _, _, _, 76, _, _]],
  ['barsAgo', [], one(when), [_, 0, 1, 2, 0, 1, 2, 0, 1, 2]],
  ['keep', [], when.map((condition, i) => [condition, close[i]]), [_, 72, 72, 72, _, _, _, 102, 102, 102]],
];

const calculate = (name: string, lengths: number[], given: readonly unknown[][]) => {
  const next = LIBRARY[name]!.make(...lengths) as (...values: unknown[]) => number | boolean;
  return given.map((values) => next(...values));
};

test('each function of the library is here', () => {
  expect(new Set(rows.map(([name]) => name))).toEqual(new Set(Object.keys(LIBRARY)));
});

test.each(rows)('%s(%j)', (name, lengths, given, expected) => {
  const found = calculate(name, lengths, given);
  // Fractions and roots only come near, all others are exact.
  if (name === 'rsi' || name === 'deviation') {
    expect(found.map((value) => Number(value).toFixed(11))).toEqual(expected.map((value) => Number(value).toFixed(11)));
  } else {
    expect(found).toEqual(expected);
  }
});

test.each(['sma', 'ema', 'wma', 'wilder', 'sum', 'highest', 'lowest', 'regression'])(
  '%s of a length of 1 is the value',
  (name) => {
    expect(calculate(name, [1], one(close))).toEqual(close);
  },
);

test.each(rows.filter(([, , given]) => given !== bars && given[0]!.length === 1 && typeof given[0]![0] === 'number'))(
  '%s(%j): endless is missing',
  (name, lengths, given) => {
    const endless = given.map(([value]) => [Number.isNaN(value) ? Infinity : value]);
    expect(calculate(name, lengths, endless)).toEqual(calculate(name, lengths, given));
  },
);
