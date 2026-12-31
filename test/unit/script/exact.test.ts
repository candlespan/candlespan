import { describe, expect, test } from 'vitest';
import { ema, regression, sma, wilder, wma } from '../../../src/script/averages.ts';
import { crosses } from '../../../src/script/events.ts';
import { atr, rsi } from '../../../src/script/moves.ts';
import { deviation, highest, lowest, sum, swingHigh, total } from '../../../src/script/windows.ts';
import { randomSource } from '../../helpers/markets.ts';
import { slowEma, slowRsi } from '../../helpers/slow-indicators.ts';

// Against sums over whole ticks, which have no rounding before the last step.
const MARKETS = [
  { digits: 2, start: 100, step: 40 },
  { digits: 5, start: 1.1, step: 30 },
  { digits: 2, start: 60_000, step: 5000 },
  { digits: 8, start: 0.00001234, step: 9 },
];
const LENGTHS = [1, 2, 3, 14, 200];

function ticksOf({ digits, start, step }: (typeof MARKETS)[number], count = 600): number[] {
  const random = randomSource(digits + step);
  let ticks = Math.round(start * 10 ** digits);
  return Array.from({ length: count }, () =>
    random() < 0.3 ? ticks : (ticks = Math.max(1, ticks + Math.round((random() - 0.5) * 2 * step))),
  );
}

const add = (values: readonly number[]) => values.reduce((all, value) => all + value, 0);

/** From the last values in ticks, as the text books write it. */
const books: Record<string, { make: (length: number) => (value: number) => number; of: (last: number[]) => number }> = {
  sma: { make: sma, of: (last) => add(last) / last.length },
  sum: { make: sum, of: add },
  highest: { make: highest, of: (last) => Math.max(...last) },
  lowest: { make: lowest, of: (last) => Math.min(...last) },
  wma: { make: wma, of: (last) => add(last.map((value, i) => value * (i + 1))) / add(last.map((_, i) => i + 1)) },
  deviation: {
    make: deviation,
    of: (last) =>
      Math.sqrt(Math.max(0, last.length * add(last.map((value) => value * value)) - add(last) ** 2)) / last.length,
  },
  regression: {
    make: regression,
    of(last) {
      const n = last.length;
      if (n === 1) {
        return last[0]!;
      }
      const middle = (n - 1) / 2;
      const slope = add(last.map((value, i) => (i - middle) * value)) / add(last.map((_, i) => (i - middle) ** 2));
      return add(last) / n + slope * middle;
    },
  },
};

describe.each(MARKETS)('a price of $start', (market) => {
  const ticks = ticksOf(market);
  const size = 10 ** market.digits;
  const prices = ticks.map((tick) => tick / size);

  test.each(Object.keys(books))('%s', (name) => {
    const { make, of } = books[name]!;
    for (const length of LENGTHS) {
      const found = prices.map(make(length));
      ticks.forEach((_, i) => {
        if (i < length - 1) {
          return expect(found[i]).toBeNaN();
        }
        const last = ticks.slice(i + 1 - length, i + 1);
        const right = of(last) / size;
        const scale = name === 'sum' ? prices[i]! * length : prices[i]!;
        if (!(Math.abs(found[i]! - right) <= 1e-9 * scale)) {
          expect(`${name}(${length}) at ${i}: ${found[i]}`).toBe(right);
        }
      });
    }
  });

  test('ema, wilder, rsi and atr', () => {
    const near = (found: number[], right: number[], scale: number) =>
      found.forEach((value, i) => {
        if (Number.isNaN(right[i])) {
          expect(value).toBeNaN();
        } else if (!(Math.abs(value - right[i]!) <= 1e-9 * scale)) {
          expect(`${i}: ${value}`).toBe(right[i]);
        }
      });
    for (const length of LENGTHS) {
      near(prices.map(ema(length)), slowEma(prices, length), prices[0]!);
      near(prices.map(rsi(length)), slowRsi(prices, length), 100);
      // As Wilder wrote it.
      const ranges = prices.map((price, i) => Math.abs(price - (prices[i - 1] ?? price)));
      let before = NaN;
      const smoothed = ranges.map((range, i) => {
        if (i < length - 1) {
          return NaN;
        }
        return (before =
          i === length - 1 ? add(ranges.slice(0, length)) / length : (before * (length - 1) + range) / length);
      });
      near(ranges.map(wilder(length)), smoothed, prices[0]!);
      near(prices.map((price) => ({ high: price, low: price, close: price })).map(atr(length)), smoothed, prices[0]!);
    }
  });

  test('total', () => {
    expect(prices.map(total()).at(-1)! / (add(ticks) / size)).toBeCloseTo(1, 11);
  });
});

test('a price of 1e15 that has left the window leaves nothing behind', () => {
  const after = [1e15, 0.1, 0.2, 0.3].map(sum(3));
  expect(after.at(-1)).toBe([0.1, 0.2, 0.3].map(sum(3)).at(-1));
});

test('a price that stands still is its own average, has no spread and never crosses', () => {
  const random = randomSource(3);
  for (let i = 0; i < 1000; i++) {
    const price = Math.round(random() * 10_000) / 100 + 0.01;
    const values = [...Array.from({ length: 7 }, () => random() * 100), ...Array<number>(40).fill(price)];
    for (const make of [sma, wma, regression]) {
      expect(values.map(make(20)).at(-1)).toBe(price);
    }
    for (const make of [ema, wilder]) {
      expect(values.slice(7).map(make(20)).at(-1)).toBe(price);
    }
    expect(values.map(deviation(20)).at(-1)).toBe(0);
    const average = sma(20);
    const crossed = crosses();
    expect(values.slice(7).some((value) => crossed(value, average(value)))).toBe(false);
  }
});

test('bid and ask take turns: two averages do not cross by rounding', () => {
  const quick = sma(10);
  const calm = sma(20);
  const crossed = crosses();
  const values = Array.from({ length: 1000 }, (_, i) => (i % 2 ? 1.1 : 1.1001));
  expect(values.filter((value) => crossed(quick(value), calm(value)))).toEqual([]);
});

test.each([
  [59_999.99, 60_000],
  [0.00001233, 0.00001234],
])('one tick is a cross: %f, %f', (below, above) => {
  const crossed = crosses();
  expect([below, above].map((value, i) => crossed(value, i ? below : above))).toEqual([false, true]);
});

test('swings are those that a search in the whole list finds', () => {
  const random = randomSource(5);
  for (let round = 0; round < 60; round++) {
    const [left, right] = [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)];
    const values = Array.from({ length: 200 }, () => (random() < 0.03 ? NaN : Math.floor(random() * 6)));
    const found = values.map(swingHigh(left, right));
    values.forEach((_, i) => {
      const at = i - right;
      const isSwing =
        at >= left &&
        values.slice(at - left, at).every((value) => value <= values[at]!) &&
        values.slice(at + 1, i + 1).every((value) => value < values[at]!);
      expect(found[i]).toBe(isSwing ? values[at] : NaN);
    });
  }
});

test('a length costs nothing before it is needed, and no more after it', () => {
  const values = Array.from({ length: 50_000 }, (_, i) => i % 97);
  const started = performance.now();
  expect(values.map(sma(2 ** 31)).every(Number.isNaN)).toBe(true);
  values.map(regression(20_000));
  // Two loops over 20,000 for each of 50,000 bars would take seconds.
  expect(performance.now() - started).toBeLessThan(3000);
});
