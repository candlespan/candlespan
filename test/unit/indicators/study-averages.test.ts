import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import { compareWithSecond, traded } from '../../helpers/indicator-cases.ts';
import { barsOf } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';
import * as rates from '../../helpers/slow-rates.ts';

const { closes } = rates;
const { NaN: none } = Number;

compareWithSecond({
  smma: [
    entry.smma,
    (bars, pick) => {
      const length = pick(1, 40);
      return [{ length }, rates.slowSmma(closes(bars), length)];
    },
  ],
  lsma: [
    entry.lsma,
    (bars, pick) => {
      const length = pick(1, 40);
      return [{ length }, rates.slowLsma(closes(bars), length)];
    },
  ],
  vwma: [
    entry.vwma,
    (bars, pick) => {
      const length = pick(1, 40);
      return [{ length }, rates.slowVwma(bars, length)];
    },
  ],
  kama: [
    entry.kama,
    (bars, pick) => {
      const [length, fast, slow] = [pick(1, 30), pick(1, 5), pick(6, 40)];
      return [{ length, fast, slow }, rates.slowKama(closes(bars), length, fast, slow)];
    },
  ],
  alma: [
    entry.alma,
    (bars, pick) => {
      const [length, offset, sigma] = [pick(1, 40), pick(0, 20) / 20, pick(1, 9)];
      return [{ length, offset, sigma }, rates.slowAlma(closes(bars), length, offset, sigma)];
    },
  ],
});

describe('worked out by hand', () => {
  // Mean 3, then (3*2 + 7)/3 and (13/3*2 + 1)/3.
  test('SMMA 3', () =>
    expectClose(valuesOf(entry.smma, barsOf([1, 3, 5, 7, 1]), { length: 3 }), {
      value: [none, none, 3, 13 / 3, 29 / 9],
    }));

  // On a straight line it is the price. Else the mean of three and their slope: 3 - 1, 8/3 - 3/2, 3 + 5/2.
  test('LSMA 3', () =>
    expectClose(valuesOf(entry.lsma, barsOf([1, 3, 5, 1, 2, 6]), { length: 3 }), {
      value: [none, none, 5, 2, 8 / 3 - 1.5, 5.5],
    }));

  // (10*1 + 20*3) / 4, and nothing was traded in the last two.
  test('VWMA 2', () =>
    expectClose(
      valuesOf(
        entry.vwma,
        traded([
          [10, 1],
          [20, 3],
          [30, 0],
          [40, 0],
        ]),
        { length: 2 },
      ),
      { value: [none, 17.5, 20, none] },
    ));

  // A straight way has the efficiency 1, so with fast 2 the factor (2/3)^2: 2 + 4/9 * (3 - 2). Then to and fro: |3 - 3| = 0, (2/31)^2.
  test('KAMA 2 2 30', () => {
    const third = 2 + 4 / 9;
    expectClose(valuesOf(entry.kama, barsOf([1, 2, 3, 2]), { length: 2 }), {
      value: [none, none, third, third + (2 / 31) ** 2 * (2 - third)],
    });
  });

  // Offset 1, sigma 2, length 2: the weights are 1 for the newest and exp(-1/2) before it.
  test('ALMA', () => {
    const weight = Math.exp(-0.5);
    expectClose(valuesOf(entry.alma, barsOf([2, 6]), { length: 2, offset: 1, sigma: 2 }), {
      value: [none, (6 + 2 * weight) / (1 + weight)],
    });
  });

  // The top is at 0.85 of the way, between two closes. So narrow a bell sees only the nearer one.
  test('ALMA with the largest sigma is the close at its top', () => {
    expectClose(valuesOf(entry.alma, barsOf([2, 6, 4]), { length: 2, offset: 0.85, sigma: 100 }), {
      value: [none, 6, 4],
    });
    expectClose(valuesOf(entry.alma, barsOf([1, 2, 3, 4, 5, 6, 7, 8, 9]), { length: 9, offset: 0.85, sigma: 100 }), {
      value: [...Array<number>(8).fill(none), 8],
    });
  });

  test('prices of a bar', () => {
    const bars = [{ time: 0, open: 1, high: 9, low: 2, close: 4 }];
    const of = (source: string) => valuesOf(entry.averagePrice, bars, { source }).value![0];
    expect(['open', 'high', 'low', 'close', 'median', 'typical', 'mean'].map(of)).toEqual([1, 9, 2, 4, 5.5, 5, 4]);
  });
});

test('KAMA has no value while a close far back can still be seen in it', () => {
  // To and fro it takes one 240th of each close: after 200 bars nearly half of the first one is left.
  const bars = barsOf(Array.from({ length: 200 }, (_, i) => 10 + (i % 2)));
  expect(valuesOf(entry.kama, bars, {}, false).value!.at(-1)).toBeNaN();
  expect(valuesOf(entry.kama, bars, {}, true).value!.at(-1)).toBeGreaterThan(10);
  // One way it takes a half.
  expect(
    valuesOf(entry.kama, barsOf(Array.from({ length: 200 }, (_, i) => 10 + i)), {}, false).value!.at(-1),
  ).toBeGreaterThan(200);
});
