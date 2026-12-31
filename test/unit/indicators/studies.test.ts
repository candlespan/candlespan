import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import type { Indicator } from '../../../src/indicators/define.ts';
import type { Bar } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';
import { numbers } from '../../helpers/numbers.ts';
import { slowEma } from '../../helpers/slow-indicators.ts';
import { slowAtr, slowBands, slowHma, slowRepeated, slowStochastic, slowWma } from '../../helpers/slow-studies.ts';
import {
  slowAdx,
  slowCci,
  slowDonchian,
  slowIchimoku,
  slowKeltner,
  slowMfi,
  slowObv,
  slowSar,
  slowSupertrend,
  slowWilliams,
} from '../../helpers/slow-trends.ts';

const { NaN: none } = Number;
const { atr, bollingerBands, dema, hma, stochastic, tema, wma } = entry;
const { adx, cci, donchianChannels, ichimoku, keltnerChannels, mfi, obv, parabolicSar, supertrend, williamsR } = entry;

const candle = (high: number, low: number, close: number, i: number): Bar => ({
  time: i * 60_000,
  open: close,
  high,
  low,
  close,
});

describe('worked out by hand', () => {
  // The mean is 5, the squares of the distances are 9 1 1 1 0 0 4 16, which is 32, and the root of 32 / 8 is 2.
  test('Bollinger Bands 8 2 of 2,4,4,4,5,5,7,9', () => {
    const gaps = Array<number>(7).fill(none);
    const values = valuesOf(bollingerBands, barsOf([2, 4, 4, 4, 5, 5, 7, 9]), { length: 8 });
    expectClose(values, { middle: [...gaps, 5], upper: [...gaps, 9], lower: [...gaps, 1] });
  });

  // (1 + 2*2 + 3*4)/6, (2 + 2*4 + 3*3)/6
  test('WMA 3 of 1,2,4,3', () =>
    expectClose(valuesOf(wma, barsOf([1, 2, 4, 3]), { length: 3 }), { value: [none, none, 17 / 6, 19 / 6] }));

  // Half of 4 is 2 and its root is 2: a WMA 2 over twice the WMA 2 less the WMA 4.
  test('HMA 4 of 1,2,3,5,8,13', () => {
    const quick = [none, 5 / 3, 8 / 3, 13 / 3, 7, 34 / 3];
    const slow = [none, none, none, 34 / 10, (2 + 6 + 15 + 32) / 10, (3 + 10 + 24 + 52) / 10];
    const twice = quick.map((value, i) => 2 * value - slow[i]!);
    const value = [none, none, none, none, (twice[3]! + 2 * twice[4]!) / 3, (twice[4]! + 2 * twice[5]!) / 3];
    expectClose(valuesOf(hma, barsOf([1, 2, 3, 5, 8, 13]), { length: 4 }), { value });
  });

  // EMA 2 has the factor 2/3: 3, 5, 25/3, 64/9 of 2,4,6,10,6.5. The EMA of it: 4, 62/9, 190/27. And of that: 49/9, 527/81.
  test('DEMA and TEMA 2 of 2,4,6,10,6.5', () => {
    const bars = barsOf([2, 4, 6, 10, 6.5]);
    const once = [3, 5, 25 / 3, 64 / 9];
    const twice = [4, 62 / 9, 190 / 27];
    const thrice = [49 / 9, 527 / 81];
    expectClose(valuesOf(dema, bars, { length: 2 }), {
      value: [none, none, ...twice.map((value, i) => 2 * once[i + 1]! - value)],
    });
    expectClose(valuesOf(tema, bars, { length: 2 }), {
      value: [none, none, none, ...thrice.map((value, i) => 3 * once[i + 2]! - 3 * twice[i + 1]! + value)],
    });
  });

  // Ranges 2, then 3 up from the close 9 to 12, then 4 down from 12 to 8, then 1: (2 + 3 + 4) / 3 = 3, (2 * 3 + 1) / 3.
  test('ATR 3 counts the gap to the close before', () => {
    const bars = [candle(10, 8, 9, 0), candle(12, 11, 12, 1), candle(9, 8, 8.5, 2), candle(9, 8, 9, 3)];
    expectClose(valuesOf(atr, bars, { length: 3 }), { value: [none, none, 3, 7 / 3] });
  });

  // Windows of 2: 8 to 12 with the close 11 is 75, 9 to 13 with 10 is 25, 9 to 13 with 13 is 100.
  test('Stochastic 2 2 2', () => {
    const bars = [candle(10, 8, 9, 0), candle(12, 9, 11, 1), candle(13, 9, 10, 2), candle(13, 10, 13, 3)];
    expectClose(valuesOf(stochastic, bars, { length: 2, smoothing: 2, signal: 2 }), {
      k: [none, none, 50, 62.5],
      d: [none, none, none, 56.25],
    });
    expect(valuesOf(stochastic, barsOf([5, 5, 5, 5, 5, 5]), { length: 2, smoothing: 1, signal: 1 }).k).toEqual([
      none,
      50,
      50,
      50,
      50,
      50,
    ]);
  });
});

function colorsOf(bars: readonly Bar[], length: number, multiplier: number): readonly (string | null)[] {
  const { value } = supertrend.calculate(
    bars,
    { length, multiplier, upColor: '', downColor: '', width: 1 },
    about(),
  ) as unknown as { value: { colors: (string | null)[] } };
  return value.colors;
}

test('a second calculation gives the same, for random bars and lengths', () => {
  const pick = numbers(20261227);
  for (let seed = 0; seed < 120; seed++) {
    const bars = generateBars(pick(1, 260), { seed });
    const [length, second, third] = [pick(1, 60), pick(1, 9), pick(1, 9)];
    const { dema: double, tema: triple } = slowRepeated(bars, length);
    expectClose(valuesOf(bollingerBands, bars, { length, deviations: second }), slowBands(bars, length, second), 6);
    expectClose(valuesOf(wma, bars, { length }), { value: slowWma(bars, length) });
    expectClose(valuesOf(hma, bars, { length }), { value: slowHma(bars, length) });
    expectClose(valuesOf(dema, bars, { length }), { value: double });
    expectClose(valuesOf(tema, bars, { length }), { value: triple });
    expectClose(valuesOf(atr, bars, { length }), { value: slowAtr(bars, length) });
    expectClose(
      valuesOf(stochastic, bars, { length, smoothing: second, signal: third }),
      slowStochastic(bars, length, second, third),
    );
    expectClose(valuesOf(adx, bars, { length, smoothing: second }), slowAdx(bars, length, second));
    expectClose(
      valuesOf(cci, bars, { length }),
      { value: length === 1 ? bars.map(() => 0) : slowCci(bars, length) },
      6,
    );
    expectClose(valuesOf(williamsR, bars, { length }), { value: slowWilliams(bars, length) });
    expectClose(valuesOf(obv, bars), { value: slowObv(bars) });
    expectClose(valuesOf(mfi, bars, { length }), { value: slowMfi(bars, length) });
    expectClose(valuesOf(donchianChannels, bars, { length }), slowDonchian(bars, length));
    const middle = slowEma(
      bars.map((bar) => bar.close),
      length,
    );
    expectClose(
      valuesOf(keltnerChannels, bars, { length, multiplier: third, atrLength: second }),
      slowKeltner(bars, middle, third, second),
    );
    expectClose(
      valuesOf(ichimoku, bars, { conversion: second, base: third, span: length }),
      slowIchimoku(bars, second, third, length),
    );
    expectClose(valuesOf(parabolicSar, bars, { step: second / 100, most: 0.2 }), {
      value: slowSar(bars, second / 100, 0.2),
    });
    const slow = slowSupertrend(bars, second, third / 2);
    expectClose(valuesOf(supertrend, bars, { length: second, multiplier: third / 2 }), { value: slow.value });
    expect(colorsOf(bars, second, third / 2)).toEqual(
      slow.isUp.map((isUp, i) => (isUp || i < second - 1 ? null : 'downColor')),
    );
  }
});

const all: readonly Indicator[] = entry.builtIn;

// Without turns there is no zigzag.
test.each(all.filter(({ id }) => id !== 'zigzag').map((indicator) => [indicator.name, indicator] as const))(
  '%s: a price that does not move gives a flat line',
  (_, indicator) => {
    const bars = barsOf(Array<number>(450).fill(0.1)).map((bar, i) => ({ ...bar, time: i * 86_400_000, volume: 3 }));
    for (const [plot, values] of Object.entries(valuesOf(indicator, bars))) {
      if (indicator.plots[plot]!.type === 'mark') {
        continue;
      }
      const shown = values.filter((value) => !Number.isNaN(value));
      expect(shown.length).toBeGreaterThan(300);
      expect(Math.max(...shown) - Math.min(...shown)).toBeLessThan(1e-12);
    }
  },
);

/** From the first bar on: another one gives another level. */
const SUMS = ['obv', 'accumulation-distribution', 'price-volume-trend'];

test.each(all.filter(({ id }) => SUMS.includes(id)).map((indicator) => [indicator.name, indicator] as const))(
  '%s: the level depends on the first bar, the moves do not',
  (_, indicator) => {
    const whole = generateBars(300, { seed: 5 });
    const [now, later] = [valuesOf(indicator, whole.slice(100)).value!, valuesOf(indicator, whole).value!.slice(100)];
    // The first bar has no bar before it.
    for (let i = 2; i < now.length; i++) {
      expect(now[i]! - now[1]!).toBeCloseTo(later[i]! - later[1]!, 6);
    }
  },
);

test('prices of 0 and below, as oil has had, give no infinite value', () => {
  const bars = generateBars(300, { seed: 9 }).map((bar) => ({
    ...bar,
    open: bar.open - 100,
    high: bar.high - 100,
    low: bar.low - 100,
    close: Math.round(bar.close - 100),
  }));
  for (const indicator of Object.values(entry)) {
    if (!('id' in indicator)) {
      continue;
    }
    for (const [plot, values] of Object.entries(valuesOf(indicator, bars))) {
      expect(
        values.filter((value) => Math.abs(value) > 1e9),
        `${indicator.name} ${plot}`,
      ).toEqual([]);
    }
  }
});
