import { describe, expect, test } from 'vitest';
import { decimalsOf } from '../../../src/scale/price-labels.ts';
import { logarithm, logTicks } from '../../../src/scales/logarithm.ts';
import { randomSource } from '../../helpers/markets.ts';

const SPACING = 40;

interface View {
  min: number;
  max: number;
  height: number;
  step: number;
  offset?: number;
}
const ticksOf = ({ min, max, height, step, offset = 0 }: View) => logTicks({ min, max }, height, step, SPACING, offset);

test.each([
  ['a day of trading', 100, 110, 500, [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]],
  ['the step grows', 40, 95, 500, [40, 45, 50, 55, 60, 65, 70, 80, 90]],
  ['a factor of 14', 9, 130, 500, [10, 15, 20, 30, 40, 60, 80, 100]],
  ['ten years of BTC', 370, 100_000, 400, [500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000]],
  ['the same on a phone', 370, 100_000, 250, [1000, 3000, 10_000, 30_000, 100_000]],
  ['six powers of ten', 0.05, 120_000, 500, [0.1, 1, 10, 100, 1000, 10_000, 100_000]],
  ['every second power of ten', 0.05, 2e8, 200, [1, 100, 10_000, 1e6, 1e8]],
  // 100 is always one: it is 0 % with an offset of 100, and where an index begins.
  ['every third power of ten', 20, 9.9e8, 150, [100, 100_000, 1e8]],
  ['no finer than a step', 100, 100.04, 400, [100, 100.01, 100.02, 100.03, 100.04]],
  ['no float error', 0.31, 0.36, 400, [0.31, 0.32, 0.33, 0.34, 0.35, 0.36]],
])('%s', (_, min, max, height, ticks) => {
  expect(ticksOf({ min, max, height, step: 0.01 })).toEqual(ticks);
});

test('a step of 1e-8', () => {
  const ticks = [0.000001, 0.0000012, 0.0000014, 0.0000016, 0.0000018, 0.000002, 0.0000025, 0.000003];
  expect(ticksOf({ min: 0.000001, max: 0.000003, height: 500, step: 1e-8 })).toEqual(ticks);
  const close = [100_000, 100_000.00000001, 100_000.00000002, 100_000.00000003];
  expect(ticksOf({ min: 100_000, max: 100_000.00000003, height: 400, step: 1e-8 })).toEqual(close);
});

test('a step of 5', () => {
  expect(ticksOf({ min: 3, max: 1000, height: 400, step: 5 })).toEqual([5, 10, 20, 50, 100, 200, 500, 1000]);
});

test('a round price between two steps is no tick', () => {
  expect(ticksOf({ min: 0.1, max: 12, height: 300, step: 0.25 })).toEqual([0.5, 1, 2, 5, 10]);
  // 0.1 and 0.2 are less than a hundredth away from 6/64 and 13/64.
  expect(ticksOf({ min: 0.09, max: 3.68, height: 335, step: 1 / 64 })).toEqual([0.5, 1, 2]);
});

test('a round step that is no multiple of a tick goes up to the next one', () => {
  // 0.1 is 3.2 of them, and becomes 4.
  expect(ticksOf({ min: 1, max: 1.5, height: 200, step: 1 / 32 })).toEqual([1, 1.125, 1.25, 1.375]);
});

test.each([-1e-12, 0, 1e-12])('a float error of %s decides nothing', (error) => {
  const e = 1 + error;
  const ticks = (min: number, max: number, height: number) => ticksOf({ min, max, height, step: 0.01 });
  expect(ticks(100 * e, 105 * e, 250)).toEqual([100, 101, 102, 103, 104, 105]);
  // Ticks, powers of ten and 1, 2, 5 exactly 40 px apart.
  expect(ticks(5, 5 * 1.25 ** 10 * e, 400)).toEqual([6, 8, 10, 15, 20, 30, 40]);
  expect(ticks(e, 100_000 * e, 200)).toEqual([1, 10, 100, 1000, 10_000, 100_000]);
  expect(ticks(1, 1e5 * e, 200)).toEqual([1, 10, 100, 1000, 10_000, 100_000]);
  expect(ticks(1, 1000, (120 / Math.log10(2)) * e)).toEqual([1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]);
  // 1e-5 / 1e-6 is 10.000000000000002.
  expect(ticksOf({ min: 0.001 * e, max: 0.00105 * e, height: 250, step: 1e-6 })).toEqual([
    0.001, 0.00101, 0.00102, 0.00103, 0.00104, 0.00105,
  ]);
});

test('percent stands at 100 more, and has its 0', () => {
  expect(logTicks({ min: -40, max: 85 }, 500, 0.01, SPACING, 100)).toEqual([-40, -30, -20, -10, 0, 20, 40, 60, 80]);
  expect(logTicks({ min: -3, max: 4 }, 500, 0.01, SPACING, 100)).toEqual([-3, -2, -1, 0, 1, 2, 3, 4]);
  expect(logTicks({ min: -95, max: 10_000 }, 500, 0.01, SPACING, 100)).toEqual([
    -95, -90, -80, -50, 0, 100, 400, 900, 1900, 4900, 9900,
  ]);
});

test('nothing for a range that a logarithm cannot have', () => {
  const ranges = [
    [0, 10],
    [-5, 10],
    [-10, -5],
    [10, 10],
    [10, 5],
    [NaN, 10],
    [10, NaN],
    [10, Infinity],
  ] as const;
  for (const [min, max] of ranges) {
    expect(ticksOf({ min, max, height: 500, step: 0.01 })).toEqual([]);
  }
  for (const height of [0, -500, NaN, Infinity]) {
    expect(ticksOf({ min: 1, max: 2, height, step: 0.01 })).toEqual([]);
  }
});

test('gives up on numbers too large to count in, instead of never ending', () => {
  expect(ticksOf({ min: 1e12, max: 1e12 + 1e-3, height: 400, step: 1e-8 })).toEqual([]);
  expect(ticksOf({ min: 1, max: 1e12, height: 400, step: 1e-8 })).toEqual([1, 100, 10_000, 1e6, 1e8, 1e10, 1e12]);
  // In percent both ends can be below 0.
  expect(ticksOf({ min: -99.5, max: -99.5 + 1e-13, height: 400, step: 1e-17, offset: 100 })).toEqual([]);
});

describe('20,000 random ranges', () => {
  const random = randomSource(20261225);
  /** As many between 1 and 10 as between 10 and 100. */
  const between = (from: number, to: number) => from * (to / from) ** random();
  const views: Required<View>[] = [];
  while (views.length < 20_000) {
    const step = [0.01, 0.0001, 1e-8, 0.25, 5][Math.floor(random() * 5)]!;
    const offset = step === 0.01 && random() < 0.5 ? 100 : 0; // percent
    const min = between(5, 5e6) * step;
    const max = min * between(1.004, 1.5e5);
    if (max - min >= 5 * step) {
      views.push({ min: min - offset, max: max - offset, height: 150 + 900 * random(), step, offset });
    }
  }
  /** The first ones that break a rule, with their ticks. */
  const broken = (rule: (ticks: number[], view: Required<View>) => boolean) =>
    views
      .map((view) => ({ ...view, ticks: ticksOf(view) }))
      .filter(({ ticks, ...view }) => !rule(ticks, view))
      .slice(0, 3);

  test('never closer than the spacing', () => {
    const far = (ticks: number[], { min, max, height, offset }: Required<View>) => {
      const ratio = (a: number, b: number) => Math.log((b + offset) / (a + offset));
      return ticks.every(
        (tick, i) => i === 0 || (ratio(ticks[i - 1]!, tick) / ratio(min, max)) * height >= SPACING - 1e-6,
      );
    };
    expect(broken(far)).toEqual([]);
  });

  test('never none, and none out of view', () => {
    expect(
      broken((ticks, { min, max }) => ticks.length > 0 && ticks.every((tick) => tick >= min && tick <= max)),
    ).toEqual([]);
  });

  test('each one is a multiple of the step, without a digit too many', () => {
    const exact = (tick: number, step: number) =>
      Number(tick.toFixed(decimalsOf(step))) === tick && Math.abs(tick / step - Math.round(tick / step)) < 1e-3;
    expect(broken((ticks, { step }) => ticks.every((tick) => exact(tick, step)))).toEqual([]);
  });

  test('moving the range changes no tick that is in both', () => {
    const same = (ticks: number[], view: Required<View>) => {
      const factor = 1 + 0.2 * random();
      const moved = (price: number) => (price + view.offset) * factor - view.offset;
      const [min, max] = [moved(view.min), moved(view.max)];
      const inBoth = (tick: number) => tick >= min && tick <= view.max;
      return String(ticks.filter(inBoth)) === String(ticksOf({ ...view, min, max }).filter(inBoth));
    };
    expect(broken(same)).toEqual([]);
  });
});

test('from(to(price)) is the price', () => {
  for (let price = 1e-8; price <= 1e12; price *= 1.7) {
    expect(Math.abs(logarithm.from(logarithm.to(price)) / price - 1)).toBeLessThan(1e-12);
  }
  expect(logarithm.to(100) - logarithm.to(10)).toBeCloseTo(logarithm.to(10) - logarithm.to(1), 12);
});

test('all charts share one logarithm, and nobody can change it', () => {
  expect(logarithm.ticks).toBe(logTicks);
  expect(Object.isFrozen(logarithm)).toBe(true);
});
