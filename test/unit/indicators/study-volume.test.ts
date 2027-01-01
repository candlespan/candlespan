import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import type { Indicator } from '../../../src/indicators/define.ts';
import type { Bar } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { candle, compareWithSecond, traded } from '../../helpers/indicator-cases.ts';
import { barsOf } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';
import * as spread from '../../helpers/slow-spread.ts';

const { NaN: none } = Number;

compareWithSecond({
  accumulationDistribution: [entry.accumulationDistribution, (bars) => [{}, spread.slowAd(bars)]],
  priceVolumeTrend: [entry.priceVolumeTrend, (bars) => [{}, spread.slowPvt(bars)]],
  chaikinMoneyFlow: [
    entry.chaikinMoneyFlow,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, spread.slowCmf(bars, length)];
    },
  ],
  chaikinOscillator: [
    entry.chaikinOscillator,
    (bars, pick) => {
      const [fast, slow] = [pick(1, 5), pick(6, 20)];
      return [{ fast, slow }, spread.slowChaikin(bars, fast, slow)];
    },
  ],
  forceIndex: [
    entry.forceIndex,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, spread.slowForce(bars, length)];
    },
  ],
  easeOfMovement: [
    entry.easeOfMovement,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, spread.slowEase(bars, length, 10_000)];
    },
  ],
  volumeOscillator: [
    entry.volumeOscillator,
    (bars, pick) => {
      const [fast, slow, signal] = [pick(1, 12), pick(13, 30), pick(1, 9)];
      return [{ fast, slow, signal }, spread.slowPvo(bars, fast, slow, signal)];
    },
  ],
});

describe('worked out by hand', () => {
  // A close at the high takes all, one at the low takes all off, three quarters up is a half, and a bar without a height is nothing.
  test('accumulation/distribution, money flow', () => {
    const bars = [candle(4, 0, 4, 0, 10), candle(4, 0, 0, 1, 4), candle(4, 0, 3, 2, 6), candle(2, 2, 2, 3, 5)];
    expectClose(valuesOf(entry.accumulationDistribution, bars), { value: [10, 6, 9, 9] });
    expectClose(valuesOf(entry.chaikinMoneyFlow, bars, { length: 2 }), { value: [none, 6 / 14, -1 / 10, 3 / 11] });
  });

  // Half more of 6, a third less of 9.
  test('PVT and force index', () => {
    const bars = traded([
      [10, 5],
      [15, 6],
      [10, 9],
    ]);
    expectClose(valuesOf(entry.priceVolumeTrend, bars), { value: [0, 3, 0] });
    expectClose(valuesOf(entry.forceIndex, bars, { length: 1 }), { value: [none, 30, -45] });
  });

  // The middle goes 2 up, the range is 4 and the volume 8 with a divisor of 2: 2 * 4 / (8 / 2).
  test('ease of movement 1', () => {
    expectClose(
      valuesOf(entry.easeOfMovement, [candle(4, 2, 3, 0, 1), candle(7, 3, 4, 1, 8)], { length: 1, divisor: 2 }),
      { value: [none, 2] },
    );
  });
});

describe('the volume', () => {
  const needing = [
    entry.vwma,
    entry.accumulationDistribution,
    entry.priceVolumeTrend,
    entry.chaikinMoneyFlow,
    entry.chaikinOscillator,
    entry.forceIndex,
    entry.easeOfMovement,
    entry.volumeOscillator,
    entry.obv,
    entry.mfi,
  ];

  test.each(needing.map((indicator) => [indicator.name, indicator as Indicator] as const))(
    '%s says that it needs it',
    (name, indicator) => {
      expect(() => valuesOf(indicator, barsOf([1, 2, 3]))).toThrow(`${name} needs the volume of the bars`);
    },
  );

  test.each(needing.map((indicator) => [indicator.name, indicator as Indicator] as const))(
    '%s: one bar without it is a gap, and the values come back',
    (_, indicator) => {
      const bars = generateBars(400, { seed: 3 }).map((bar, i) =>
        i === 100 ? { ...bar, volume: undefined } : bar,
      ) as Bar[];
      for (const values of Object.values(valuesOf(indicator, bars))) {
        expect(values[100]).toBeNaN();
        expect(values.slice(200).some(Number.isNaN)).toBe(false);
      }
    },
  );

  test.each(needing.map((indicator) => [indicator.name, indicator as Indicator] as const))(
    '%s: no number that is none, also when nothing is traded',
    (name, indicator) => {
      const bars = generateBars(100, { seed: 3 }).map((bar) => ({ ...bar, volume: 0 }));
      for (const values of Object.values(valuesOf(indicator, bars))) {
        const nothing = name === 'MFI' ? 50 : 0;
        expect(values.every((value) => value === nothing || Number.isNaN(value))).toBe(true);
        if (name !== 'VWMA') {
          expect(values.at(-1)).toBe(nothing);
        }
      }
    },
  );

  test('a volume below 0 is none, and the sum of the OBV goes on behind a gap', () => {
    const bars = [
      ...traded([
        [1, 5],
        [2, 7],
        [3, 9],
        [4, 2],
      ]),
    ];
    for (const volume of [undefined, -9]) {
      expectClose(
        valuesOf(
          entry.obv,
          bars.map((bar, i) => (i === 2 ? ({ ...bar, volume } as Bar) : bar)),
        ),
        { value: [0, 7, none, 9] },
      );
    }
  });

  test('MFI 2: a window with a bar whose volume nobody knows has none, also if its price has not moved', () => {
    const bars = traded([
      [4, 1],
      [5, 2],
      [5, 1],
      [4, 5],
      [5, 4],
      [6, 5],
    ]);
    // 10 up. Nothing up, 20 down. 20 up, 20 down. All up.
    expectClose(valuesOf(entry.mfi, bars, { length: 2 }), { value: [none, none, 100, 0, 50, 100] });
    const unknown = bars.map((bar, i) => (i === 2 ? ({ ...bar, volume: undefined } as unknown as Bar) : bar));
    expectClose(valuesOf(entry.mfi, unknown, { length: 2 }), { value: [none, none, none, none, 50, 100] });
  });
});
