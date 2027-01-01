import { describe, expect, test } from 'vitest';
import { ema, macd, rsi, sma } from '../../../src/indicators.ts';
import { checkInputs, type Indicator, type InputValues } from '../../../src/indicators/define.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';

const { NaN: none } = Number;

/** All values of an indicator, with the default of every input that is missing. */
function valuesOf(indicator: Indicator, closes: readonly number[], inputs: InputValues = {}, complete?: boolean) {
  const checked = checkInputs(indicator, inputs, (text) => text);
  if ('errors' in checked) {
    throw new Error(JSON.stringify(checked));
  }
  const plots = indicator.calculate(barsOf(closes), checked.values, about(complete));
  return Object.fromEntries(
    Object.entries(plots).map(([name, values]) => [name, Array.from(values as ArrayLike<number>)]),
  );
}

const valueOf = (indicator: Indicator, closes: readonly number[], length: number, complete?: boolean) =>
  valuesOf(indicator, closes, { length }, complete).value!;

function expectClose(found: readonly number[], expected: readonly number[]): void {
  expect(found).toHaveLength(expected.length);
  expected.forEach((value, i) => {
    if (Number.isNaN(value)) {
      expect(found[i], `bar ${i}`).toBeNaN();
    } else {
      expect(found[i], `bar ${i}`).toBeCloseTo(value, 12);
    }
  });
}

describe('worked out by hand', () => {
  test('SMA 3 of 1,2,3,4,5', () => expect(valueOf(sma, [1, 2, 3, 4, 5], 3)).toEqual([none, none, 2, 3, 4]));

  test('SMA 1 is the price', () => expect(valueOf(sma, [7, 0.1, 3], 1)).toEqual([7, 0.1, 3]));

  // 12/4, 16/4, 18/4, 13/4, 9/4: windows that begin at every place of a block of four.
  test('SMA 4 of 1,2,3,6,5,4,-2,2', () =>
    expect(valueOf(sma, [1, 2, 3, 6, 5, 4, -2, 2], 4)).toEqual([none, none, none, 3, 4, 4.5, 3.25, 2.25]));

  test('EMA 3 of 1,2,3,4,5', () => expect(valueOf(ema, [1, 2, 3, 4, 5], 3)).toEqual([none, none, 2, 3, 4]));

  // Mean of 2, 4, 6 is 4, and half of the way from 4 to 2 is 3.
  test('EMA 3 of 2,4,6,2', () => expect(valueOf(ema, [2, 4, 6, 2], 3)).toEqual([none, none, 4, 3]));

  // Factor 2/5: mean 25, then 25 + 2/5 * 25 = 35, then 35 - 2/5 * 15 = 29.
  test('EMA 4 of 10,20,30,40,50,20', () =>
    expectClose(valueOf(ema, [10, 20, 30, 40, 50, 20], 4), [none, none, none, 25, 35, 29]));

  test('EMA 1 is the price', () => expect(valueOf(ema, [7, 2, 3], 1)).toEqual([7, 2, 3]));

  // Changes +1, -1: averages 1/2 and 1/2. Then +2: gains (1/2 + 2)/2 = 5/4, losses 1/4, so 5/4 of 6/4.
  test('RSI 2 of 10,11,10,12', () => expectClose(valueOf(rsi, [10, 11, 10, 12], 2), [none, none, 50, 250 / 3]));

  // Changes +3, -1, +1: gains 4/3, losses 1/3, so 4 of 5. Then -2: gains 8/9, losses (2/3 + 2)/3 = 8/9.
  // Then 0: both shrink to 16/27. Then +2: gains (32/27 + 2)/3 = 86/81, losses 32/81.
  test('RSI 3 of 10,13,12,13,11,11,13', () =>
    expectClose(valueOf(rsi, [10, 13, 12, 13, 11, 11, 13], 3), [none, none, none, 80, 50, 50, 8600 / 118]));

  test('RSI: only gains 100, only losses 0, flat 50', () => {
    expect(valueOf(rsi, [1, 2, 3, 5, 5, 6], 3)).toEqual([none, none, none, 100, 100, 100]);
    expect(valueOf(rsi, [6, 5, 4, 3, 3, 1], 3)).toEqual([none, none, none, 0, 0, 0]);
    expect(valueOf(rsi, [5, 5, 5, 5, 5], 3)).toEqual([none, none, none, 50, 50]);
    // Flat at first, then a gain.
    expect(valueOf(rsi, [5, 5, 5, 6], 2)).toEqual([none, none, 50, 100]);
  });

  // Fast 2 (factor 2/3): 9/2, 15/2, 13/2, 25/6. Slow 3 (1/2): 6, 6, 9/2. Their difference: 3/2, 1/2, -1/3.
  // Signal 2 (2/3): 1, then 1 - 2/3 * 4/3 = 1/9.
  test('MACD 2 3 2 of 3,6,9,6,3', () => {
    const { macd: line, signal, histogram } = valuesOf(macd, [3, 6, 9, 6, 3], { fast: 2, slow: 3, signal: 2 });
    expectClose(line!, [none, none, 3 / 2, 1 / 2, -1 / 3]);
    expectClose(signal!, [none, none, none, 1, 1 / 9]);
    expectClose(histogram!, [none, none, none, -1 / 2, -4 / 9]);
  });
});

describe('MACD', () => {
  test('the first values are at slow - 1 and slow + signal - 2', () => {
    const {
      macd: line,
      signal,
      histogram,
    } = valuesOf(
      macd,
      Array.from({ length: 60 }, (_, i) => i ** 2),
    );
    const first = (values: number[]) => values.findIndex((value) => !Number.isNaN(value));
    expect([first(line!), first(signal!), first(histogram!)]).toEqual([25, 33, 33]);
    expect(valuesOf(macd, Array(33).fill(1)).signal).toEqual(Array(33).fill(none));
  });

  test('MACD of a flat price is 0 everywhere it has a value', () => {
    // Prices that a binary number cannot hold, where a rounding error would become a column.
    for (const price of [0.1, 0.07, 64_123.45, 1e-8, 3e12]) {
      const plots = valuesOf(macd, Array(200).fill(price));
      for (const [name, first] of [
        ['macd', 25],
        ['signal', 33],
        ['histogram', 33],
      ] as const) {
        expect(plots[name]!.slice(0, first).every(Number.isNaN)).toBe(true);
        expect(new Set(plots[name]!.slice(first))).toEqual(new Set([0]));
      }
    }
  });
});

const closes = Array.from({ length: 400 }, (_, i) => 100 + 10 * Math.sin(i / 7) + 3 * Math.sin(i * 1.7));
// The last number is the first bar with a value.
const all: [string, Indicator, InputValues, number][] = [
  ['SMA', sma, { length: 20 }, 19],
  ['EMA', ema, { length: 20 }, 19],
  ['RSI', rsi, { length: 14 }, 14],
  ['MACD', macd, {}, 25],
];

describe.each(all)('%s', (_, indicator, inputs, first) => {
  test('fewer bars than it needs: one number per bar, and no value', () => {
    for (const count of [0, 1, first]) {
      for (const values of Object.values(valuesOf(indicator, closes.slice(0, count), inputs))) {
        expect(values).toEqual(Array(count).fill(none));
      }
    }
  });

  test('has a value for every plot of its definition', () => {
    expect(Object.keys(valuesOf(indicator, closes, inputs)).sort()).toEqual(Object.keys(indicator.plots).sort());
  });

  // The same price in another unit, down to coins far below a cent. RSI has no unit.
  test.each([1e-10, 1e9])('prices times %d', (unit) => {
    const plain = valuesOf(indicator, closes, inputs);
    const scaled = valuesOf(
      indicator,
      closes.map((close) => close * unit),
      inputs,
    );
    const factor = indicator === rsi ? 1 : unit;
    for (const [name, values] of Object.entries(plain)) {
      values.forEach((value, i) => {
        if (Number.isNaN(value)) {
          expect(scaled[name]![i]).toBeNaN();
        } else {
          expect(Math.abs(scaled[name]![i]! / factor - value)).toBeLessThan(1e-9);
        }
      });
    }
  });
});

test('SMA: a huge price leaves no trace once it is out of the window', () => {
  const [crash, calm] = [1e15, 100].map((first) => valueOf(sma, [first, ...closes], 20));
  calm!.slice(20).forEach((value, i) => expect(Math.abs(crash![20 + i]! - value)).toBeLessThan(1e-10));
});

describe('RSI and the bars before the first one', () => {
  const zigzag = Array.from({ length: 200 }, (_, i) => 100 + (i % 2) - i / 5);
  const flat = (count: number) => Array<number>(count).fill(zigzag.at(-1)!);

  test('a price that stands still for hours keeps the value it had', () => {
    const values = valueOf(rsi, [...closes, ...Array<number>(20_000).fill(closes.at(-1)!)], 14);
    expect(new Set(values.slice(399)).size).toBe(1);
    expect(values.at(-1)).not.toBe(50);
  });

  test('where older bars exist, a price that has not moved gives no value', () => {
    expect(valueOf(rsi, flat(500), 14, false).every(Number.isNaN)).toBe(true);
    // It would be 50, and with ten bars more something else.
    const longer = valueOf(rsi, [...zigzag, ...flat(500)], 14);
    expect(longer.at(-1)).toBeLessThan(45);
    expect(valueOf(rsi, [...zigzag.slice(-10), ...flat(500)], 14, false).at(-1)).toBeNaN();
    // Enough moves before it stood still.
    expect(valueOf(rsi, [...zigzag, ...flat(500)], 14, false).at(-1)).toBe(longer.at(-1));
  });

  test('with moves all the time, every value from its warmup on is there', () => {
    for (const length of [1, 2, 14, 30]) {
      const values = valueOf(rsi, closes, length, false);
      expect(values.slice(12 * length).some(Number.isNaN)).toBe(false);
      expect(values.slice(12 * length)).toEqual(valueOf(rsi, closes, length).slice(12 * length));
    }
  });

  test.each([
    { length: 14, fall: 5, limit: 0.1 },
    { length: 14, fall: 20, limit: 0.15 },
    { length: 2, fall: 20, limit: 0.15 },
    { length: 50, fall: 20, limit: 0.15 },
  ])('a fall just before the first loaded bar does not show in thin trading: %o', ({ length, fall, limit }) => {
    let [compared, worst] = [0, 0];
    for (let seed = 0; seed < 40; seed++) {
      const pick = numbers(1000 + seed);
      // Four of five bars stand still, the others move by up to 2 cents.
      const thin = (count: number, from: number) => {
        let cents = from;
        return Array.from({ length: count }, () => (cents += pick(1, 5) > 1 ? 0 : pick(-2, 2)) / 100);
      };
      const [before, after] = [thin(100, 10_000), thin(900, 10_000 - 100 * fall)];
      const whole = valueOf(rsi, [...before, ...after], length).slice(100);
      valueOf(rsi, after, length, false).forEach((value, i) => {
        if (Number.isNaN(value)) {
          return;
        }
        compared++;
        worst = Math.max(worst, Math.abs(value - whole[i]!));
      });
    }
    expect(worst).toBeLessThan(limit);
    // And it is not all gaps.
    expect(compared).toBeGreaterThan(0.2 * 40 * 900);
  });

  test('on a liquid stock with moves of some cents a minute it is there right after the warmup', () => {
    for (let seed = 0; seed < 100; seed++) {
      const pick = numbers(2000 + seed);
      let cents = 10_000;
      const liquid = Array.from({ length: 300 }, () => (cents += pick(-5, 5)) / 100);
      expect(
        valueOf(rsi, liquid, 14, false)
          .slice(12 * 14)
          .some(Number.isNaN),
        `seed ${seed}`,
      ).toBe(false);
    }
  });

  test('prices of 0 that never move give no value either while older bars exist', () => {
    expect(valueOf(rsi, Array(50).fill(0), 14, false).every(Number.isNaN)).toBe(true);
    expect(valueOf(rsi, Array(50).fill(0), 14).at(-1)).toBe(50);
  });

  test('after wild moves it waits longer: the unknown ones may have been as wild', () => {
    const calm = (count: number) => Array.from({ length: count }, (_, i) => 100 + (i % 2));
    const wild = Array.from({ length: 30 }, (_, i) => 100 + 100 * (i % 2));
    const loaded = [...calm(20), ...wild, ...calm(400)];
    for (const unit of [1e-9, 1, 1e6]) {
      const prices = loaded.map((price) => price * unit);
      const values = valueOf(rsi, prices, 14, false);
      const first = values.findIndex((value) => !Number.isNaN(value));
      expect(first).toBeGreaterThan(150);
      expect(first).toBeLessThan(200);
      const whole = valueOf(
        rsi,
        [...wild, ...wild, ...loaded].map((price) => price * unit),
        14,
      ).slice(60);
      values.forEach((value, i) => {
        if (i >= first) {
          expect(Math.abs(value - whole[i]!)).toBeLessThan(0.1);
        }
      });
    }
  });

  test('RSI 1 looks at one change only', () => {
    expect(valueOf(rsi, [5, 6, 6, 5, 5, 5, 6], 1)).toEqual([none, 100, 50, 0, 50, 50, 100]);
    expect(valueOf(rsi, [5, 6, 6, 5], 1, false).slice(2)).toEqual([50, 0]);
  });
});
