import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import type { TradingHours } from '../../../src/types.ts';
import { candle, compareWithSecond, gaps } from '../../helpers/indicator-cases.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';
import * as rates from '../../helpers/slow-rates.ts';
import * as spread from '../../helpers/slow-spread.ts';

const { closes } = rates;
const { NaN: none } = Number;

compareWithSecond({
  percentB: [
    entry.percentB,
    (bars, pick) => {
      const [length, deviations] = [pick(1, 40), pick(1, 3)];
      return [{ length, deviations }, spread.slowPercentB(bars, length, deviations)];
    },
  ],
  bandwidth: [
    entry.bandwidth,
    (bars, pick) => {
      const [length, deviations] = [pick(1, 40), pick(1, 3)];
      return [{ length, deviations }, spread.slowBandwidth(bars, length, deviations)];
    },
  ],
  standardDeviation: [
    entry.standardDeviation,
    (bars, pick) => {
      const length = pick(1, 40);
      return [
        { length },
        spread.slowBandwidth(bars, length, 1).map((width, i) => (width * rates.mean(closes(bars), length)[i]!) / 200),
      ];
    },
  ],
  historicalVolatility: [
    entry.historicalVolatility,
    (bars, pick) => {
      const [length, days] = [pick(2, 40), pick(200, 365)];
      return [{ length, days }, spread.slowVolatility(bars, length, days)];
    },
  ],
  envelopes: [
    entry.envelopes,
    (bars, pick) => {
      const [length, percent] = [pick(1, 40), pick(1, 20) / 2];
      return [{ length, percent }, spread.slowEnvelopes(bars, length, percent)];
    },
  ],
  choppiness: [
    entry.choppiness,
    (bars, pick) => {
      const length = pick(2, 40);
      return [{ length }, spread.slowChoppiness(bars, length)];
    },
  ],
  massIndex: [
    entry.massIndex,
    (bars, pick) => {
      const [smoothing, length] = [pick(1, 15), pick(1, 30)];
      return [{ smoothing, length }, spread.slowMass(bars, smoothing, length)];
    },
  ],
  ulcerIndex: [
    entry.ulcerIndex,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, spread.slowUlcer(bars, length)];
    },
  ],
});

test('Donchian looks at each high and each low once', () => {
  let reads = 0;
  const bars = barsOf([1, 2, 3]).map((bar) => ({
    ...bar,
    get high() {
      return (reads++, bar.high);
    },
    get low() {
      return (reads++, bar.low);
    },
  }));
  expect(valuesOf(entry.donchianChannels, bars, { length: 2 })).toEqual({
    middle: [none, 1.5, 2.5],
    upper: [none, 2, 3],
    lower: [none, 1, 2],
  });
  expect(reads).toBe(6);
});

describe('worked out by hand', () => {
  // Ranges 2, 3 and 4 of a height of 5, so log(9 / 5) / log(3).
  test('Choppiness 3', () => {
    const bars = [candle(10, 8, 9, 0), candle(12, 10, 11, 1), candle(13, 9, 12, 2)];
    expectClose(valuesOf(entry.choppiness, bars, { length: 3 }), {
      value: [none, none, (100 * Math.log(9 / 5)) / Math.log(3)],
    });
  });

  // Depths 0, 10 and 5 % of 100 or 100, the root of (0 + 100) / 2 and of (100 + 0) / 2 with length 2.
  test('Ulcer index 2', () => {
    expectClose(valuesOf(entry.ulcerIndex, barsOf([100, 100, 90, 95]), { length: 2 }), {
      value: [none, none, Math.sqrt(50), Math.sqrt(50)],
    });
  });

  // 2,4,4,4,5,5,7,9: mean 5, deviation 2. The last close is at the upper band.
  test('%B, BandWidth and the deviation 8', () => {
    const bars = barsOf([2, 4, 4, 4, 5, 5, 7, 9]);
    expectClose(valuesOf(entry.percentB, bars, { length: 8 }), { value: [...gaps(7), 1] });
    expectClose(valuesOf(entry.bandwidth, bars, { length: 8 }), { value: [...gaps(7), 160] });
    expectClose(valuesOf(entry.standardDeviation, bars, { length: 8 }), { value: [...gaps(7), 2] });
  });

  // Moves of ln 2 and 0: the deviation is ln 2 / root 2. A year has 252 days, 52 weeks and 12 months, and a day of 6.5 hours 13 halves.
  test('historical volatility for a year', () => {
    const bars = barsOf([1, 2, 2]);
    const move = Math.log(2) / Math.SQRT2;
    const at = (interval: string, hours?: TradingHours) =>
      valuesOf(
        entry.historicalVolatility,
        bars,
        { length: 2 },
        { ...about(), interval: interval as '1D', symbol: { ...about().symbol, ...(hours && { hours }) } },
      ).value![2]!;
    expect(at('1D')).toBeCloseTo(100 * move * Math.sqrt(252), 9);
    expect(at('1W')).toBeCloseTo(100 * move * Math.sqrt(52), 9);
    expect(at('1M')).toBeCloseTo(100 * move * Math.sqrt(12), 9);
    expect(at('2W')).toBeCloseTo(100 * move * Math.sqrt(26), 9);
    expect(at('3M')).toBeCloseTo(100 * move * Math.sqrt(4), 9);
    expect(at('1h')).toBeCloseTo(100 * move * Math.sqrt(252 * 24), 9);
    expect(at('30m', { week: { mon: ['09:30-16:00'] } })).toBeCloseTo(100 * move * Math.sqrt(252 * 13), 9);
    // A break has no bars, and they begin anew behind it: 3 and 3 hours of 2.5 and 3. A short day does not count.
    const tokyo = { week: { mon: ['09:00-11:30', '12:30-15:30'], tue: ['09:00-11:30'] } };
    expect(at('30m', tokyo)).toBeCloseTo(100 * move * Math.sqrt(252 * 11), 9);
    expect(at('1h', tokyo)).toBeCloseTo(100 * move * Math.sqrt(252 * 6), 9);
    expect(at('1m', { week: { mon: ['00:00-00:31'] } })).toBeCloseTo(100 * move * Math.sqrt(252 * 31), 9);
  });
});
