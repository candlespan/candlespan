import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import type { Bar } from '../../../src/types.ts';
import { coarse, generateBars } from '../../helpers/bars.ts';
import { candle, compareWithSecond, gaps, type Lines } from '../../helpers/indicator-cases.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';
import { numbers } from '../../helpers/numbers.ts';
import * as spread from '../../helpers/slow-spread.ts';

const { NaN: none } = Number;

compareWithSecond({
  aroon: [
    entry.aroon,
    (bars, pick) => {
      const length = pick(1, 40);
      return [{ length }, spread.slowAroon(bars, length)];
    },
  ],
  aroonOscillator: [
    entry.aroonOscillator,
    (bars, pick) => {
      const length = pick(1, 40);
      const { up, down } = spread.slowAroon(bars, length);
      return [{ length }, up!.map((value, i) => value - down![i]!)];
    },
  ],
  vortex: [
    entry.vortex,
    (bars, pick) => {
      const length = pick(1, 40);
      return [{ length }, spread.slowVortex(bars, length)];
    },
  ],
  alligator: [
    entry.alligator,
    (bars, pick) => {
      const [jaw, teeth, lips] = [pick(1, 20), pick(1, 20), pick(1, 20)];
      return [{ jaw, teeth, lips }, spread.slowAlligator(bars, jaw, teeth, lips)];
    },
  ],
  bullPower: [
    entry.bullPower,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, spread.slowPowers(bars, length).bull];
    },
  ],
  bearPower: [
    entry.bearPower,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, spread.slowPowers(bars, length).bear];
    },
  ],
  chandelierExit: [
    entry.chandelierExit,
    (bars, pick) => {
      const [length, multiplier] = [pick(1, 40), pick(1, 6)];
      return [{ length, multiplier }, spread.slowChandelier(bars, length, multiplier)];
    },
  ],
  zigzag: [
    entry.zigzag,
    (bars, pick) => {
      const deviation = pick(1, 8);
      return [{ deviation }, spread.slowZigzag(bars, deviation)];
    },
  ],
});

describe('worked out by hand', () => {
  // The high of 9 is two moves old, the low of 1 is new.
  test('Aroon 4', () => {
    const bars = [candle(5, 4, 5, 0), candle(6, 4, 5, 1), candle(9, 5, 5, 2), candle(8, 3, 5, 3), candle(7, 1, 5, 4)];
    expectClose(valuesOf(entry.aroon, bars, { length: 4 }), { up: [...gaps(4), 50], down: [...gaps(4), 100] });
    expectClose(valuesOf(entry.aroonOscillator, bars, { length: 4 }), { value: [...gaps(4), -50] });
  });

  // Up |12 - 8| and |13 - 10|, down |10 - 10| and |9 - 12|, by the ranges 3 and 4.
  test('Vortex 2', () => {
    const bars = [candle(10, 8, 9, 0), candle(12, 10, 11, 1), candle(13, 9, 12, 2)];
    expectClose(valuesOf(entry.vortex, bars, { length: 2 }), { plus: [none, none, 1], minus: [none, none, 3 / 7] });
  });

  // Ranges 2 and 3: the average is 2.5. Highest 12, lowest 8.
  test('Chandelier exit 2 2', () => {
    const bars = [candle(10, 8, 9, 0), candle(12, 10, 11, 1)];
    expectClose(valuesOf(entry.chandelierExit, bars, { length: 2, multiplier: 2 }), {
      long: [none, 7],
      short: [none, 13],
    });
  });
});

describe('fractals', () => {
  test('stand at the bar that proves them, for random bars', () => {
    const pick = numbers(7);
    for (let seed = 0; seed < 40; seed++) {
      const bars = coarse(generateBars(pick(1, 150), { seed }));
      const length = pick(1, 4);
      const plots = entry.fractals.calculate(bars, { length, highColor: '', lowColor: '' }, about()) as Record<
        string,
        (string | null)[]
      >;
      const placesOf = (letter: string, texts: (string | null)[]) =>
        texts.flatMap((text, i) => (text === letter ? [i - length] : []));
      expect({ high: placesOf('H', plots.high!), low: placesOf('L', plots.low!) }).toEqual(
        spread.slowFractals(bars, length),
      );
    }
  });
});

describe('zigzag', () => {
  const colorsOf = (bars: readonly Bar[], deviation: number) =>
    (
      entry.zigzag.calculate(bars, { deviation, color: '', lastColor: '', width: 1 }, about()) as unknown as {
        value: { colors: unknown[] };
      }
    ).value.colors;

  // Up to 20, down to 10, a little up. 10 is not proved yet, and the line goes on to the close.
  test('by hand', () => {
    const bars = barsOf([10, 15, 20, 16, 10, 10.5]);
    expectClose(valuesOf(entry.zigzag, bars, { deviation: 20 }), { value: [10, 15, 20, 15, 10, 10.5] });
    expect(colorsOf(bars, 20)).toEqual([null, null, null, 'lastColor', 'lastColor', 'lastColor']);
  });

  test('there is none without a turn', () => {
    expect(valuesOf(entry.zigzag, barsOf([10, 10.1, 10.2])).value).toEqual([none, none, none]);
    expect(valuesOf(entry.zigzag, []).value).toEqual([]);
  });

  test('while older bars load it begins where both ways agree', () => {
    const bars = barsOf([10, 15, 20, 16, 10, 14, 20]);
    // Taken to fall at first, 10 is the first low. Taken to rise, it is no turn at all. So nobody knows the line before 20.
    expect(valuesOf(entry.zigzag, bars, { deviation: 20 }, false).value).toEqual([none, none, 20, 15, 10, 15, 20]);
  });

  // From 80 to 100 it is more than 22 %, back only 20 %. Did the price come from 102, then it never turned at 100.
  test('a first high that a higher one before the bars can hide is held back', () => {
    const bars = barsOf([102, 80, 100, 70, 90]);
    expectClose(valuesOf(entry.zigzag, bars, { deviation: 22 }, true), {
      value: [102, 102 - 32 / 3, 102 - 64 / 3, 70, 90],
    });
    expectClose(valuesOf(entry.zigzag, bars.slice(1), { deviation: 22 }, false), { value: [none, none, 70, 90] });
    // A first low after a high far above it is one, wherever the price came from.
    expectClose(valuesOf(entry.zigzag, barsOf([100, 70, 90, 70]), { deviation: 22 }, false), {
      value: [none, 70, 90, 70],
    });
  });

  // Whole prices in half of the charts, so that many highs are equal.
  test.each([1, 3, 8])('deviation %d: no line that jumps when older bars load', (deviation) => {
    let known = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const bars = generateBars(400, { seed });
      const whole =
        seed % 2 ? bars : bars.map((bar) => ({ ...bar, high: Math.ceil(bar.high), low: Math.floor(bar.low) }));
      const right = valuesOf(entry.zigzag, whole, { deviation }, true).value!.slice(200);
      const values = valuesOf(entry.zigzag, whole.slice(200), { deviation }, false).value!;
      const wrong = values.flatMap((value, i) =>
        Number.isNaN(value) || Math.abs(value - right[i]!) < 1e-9
          ? []
          : [`seed ${seed}, bar ${i}: ${value} and not ${right[i]}`],
      );
      expect(wrong).toEqual([]);
      known += values.filter((value) => !Number.isNaN(value)).length;
    }
    expect(known).toBeGreaterThan(10_000);
  });
});

describe('pivot points', () => {
  const levels = (bars: readonly Bar[], known: Parameters<typeof valuesOf>[3]) =>
    valuesOf(entry.pivotPoints, bars, {}, known);
  const at = (date: string, high: number, low: number, close: number): Bar => ({
    time: Date.parse(date),
    open: low,
    high,
    low,
    close,
  });

  // High 12, low 6, close 9: the pivot 9, and 9 * 2 - 6, 9 + 6, 12 + 2 * 3.
  const expected = { pivot: 9, r1: 12, s1: 6, r2: 15, s2: 3, r3: 18, s3: 0 };
  const second = (values: Lines, i: number) =>
    Object.fromEntries(Object.entries(values).map(([plot, each]) => [plot, each[i]]));

  test.each([
    ['a day', '1h', ['2026-03-02T09:00Z', '2026-03-02T22:00Z', '2026-03-03T00:00Z', '2026-03-03T05:00Z']],
    ['a month', '1D', ['2026-02-02', '2026-02-27', '2026-03-02', '2026-03-31']],
    ['a year', '1W', ['2025-01-06', '2025-12-29', '2026-01-05', '2026-06-01']],
  ])('of %s for %s', (_, interval, dates) => {
    const bars = [
      at(dates[0]!, 12, 8, 10),
      at(dates[1]!, 10, 6, 9),
      at(dates[2]!, 30, 20, 25),
      at(dates[3]!, 99, 1, 5),
    ];
    const values = levels(bars, { ...about(), interval: interval as '1h' });
    expect(values.pivot!.slice(0, 2)).toEqual([none, none]);
    expect([second(values, 2), second(values, 3)]).toEqual([expected, expected]);
  });

  test('of a period whose beginning is not loaded there are none', () => {
    const bars = [at('2026-02-02', 12, 6, 9), at('2026-03-02', 12, 6, 9), at('2026-04-01', 1, 1, 1)];
    expect(levels(bars, false).pivot).toEqual([none, none, 9]);
    expect(levels(bars, true).pivot).toEqual([none, 9, 9]);
  });

  // Wherever the loaded bars begin, the first one after the warmup has the levels of a whole period.
  test.each([
    ['1D', 1, 430],
    ['1W', 7, 120],
    ['1M', 31, 30],
  ] as const)('with %s the warmup holds the period before', (interval, days, count) => {
    const chart = { ...about(false), interval };
    const warmup = entry.pivotPoints.warmup({ size: 2, pivotColor: '', resistanceColor: '', supportColor: '' }, chart);
    const bars = generateBars(count + warmup, { start: Date.UTC(2023, 0, 2), step: days * 86_400_000 });
    const late = Array.from({ length: count }, (_, first) => first).filter((first) =>
      Number.isNaN(levels(bars.slice(first, first + warmup + 1), chart).pivot!.at(-1)),
    );
    expect(late).toEqual([]);
    expect(warmup).toBeLessThanOrEqual(2 * Math.ceil(372 / days));
  });
});
