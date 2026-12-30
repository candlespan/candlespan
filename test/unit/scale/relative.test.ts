import { describe, expect, test } from 'vitest';
import { PriceAxis } from '../../../src/scale/price-axis.ts';
import { formatNumber } from '../../../src/scale/price-labels.ts';
import { indexOf, indexTicks, percentOf, percentText, percentTicks } from '../../../src/scale/relative.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import { randomSource } from '../../helpers/markets.ts';

const SPACING = 40;

const textsOf = (axis: PriceAxis, base: number) => {
  const { prices, digits } = percentTicks(axis, base, SPACING);
  return prices.map((price) => percentText(percentOf(price, base), digits, 'en'));
};

const indexTextsOf = (axis: PriceAxis, base: number) => {
  const { prices, digits } = indexTicks(axis, base, SPACING);
  return prices.map((price) => formatNumber(indexOf(price, base), digits, 'en'));
};

test('the change since a close', () => {
  expect(percentOf(101.24, 93.39)).toBeCloseTo(8.405610879, 9);
  expect(percentOf(13.64, 8.91)).toBeCloseTo(53.086419753, 9);
  expect(percentOf(-36.98, 18.27)).toBeCloseTo(-302.40831965, 9);
  expect(percentOf(121, 100)).toBeCloseTo(21, 9);
});

test('its text', () => {
  expect(['en', 'pl', 'de'].map((locale) => percentText(8.4056, 2, locale))).toEqual([
    '+8.41%',
    '+8,41%',
    '+8,41\u00a0%',
  ]);
  expect(percentText(-36.98, 2, 'en')).toBe('-36.98%');
  expect(percentText(12, 0, 'en')).toBe('+12%');
});

test('nothing has no sign', () => {
  expect([0, -0.001, 0.004].map((percent) => percentText(percent, 2, 'en'))).toEqual(['0.00%', '0.00%', '0.00%']);
  expect(percentText(0, 0, 'en')).toBe('0%');
});

test('above 1,000 and below -99', () => {
  const texts = ['en', 'pl', 'de'].map((locale) => percentText(6200, 2, locale));
  expect(texts).toEqual(['+6,200.00%', '+6200,00%', '+6.200,00\u00a0%']);
  expect(percentText(-99.9, 2, 'en')).toBe('-99.90%');
});

test.each([
  ['a week', 90, 112, 400, 100, '-10% -5% 0% +5% +10%'],
  ['a base that is not round', 90, 105, 300, 93.39, '0% +5% +10%'],
  [
    'a step below one percent',
    99.9,
    100.1,
    400,
    100,
    '-0.10% -0.08% -0.06% -0.04% -0.02% 0.00% +0.02% +0.04% +0.06% +0.08% +0.10%',
  ],
  [
    'ten dollars of a coin',
    64_000,
    64_010,
    400,
    64_210,
    '-0.326% -0.324% -0.322% -0.320% -0.318% -0.316% -0.314% -0.312%',
  ],
  ['prices below 0', -50, 30, 400, 20.11, '-300% -250% -200% -150% -100% -50% 0%'],
  [
    'a tiny part of the base',
    15,
    15.2,
    200,
    1e8,
    '-99.99998500% -99.99998495% -99.99998490% -99.99998485% -99.99998480%',
  ],
])('%s', (_, min, max, height, base, texts) => {
  expect(textsOf(new PriceAxis({ min, max }, height), base).join(' ')).toBe(texts);
});

test.each([
  ['the ticks of M3a', 60, 185, 500, 100, '-40% -30% -20% -10% 0% +20% +40% +60% +80%'],
  ['a quiet week', 97, 104, 500, 100, '-3% -2% -1% 0% +1% +2% +3% +4%'],
  ['ten years', 370, 100_000, 400, 370, '0% +100% +400% +900% +1,900% +4,900% +9,900% +19,900%'],
  // A step that fits only the whole range would leave nothing but 0 %, and in the next row nothing below -99.9 %.
  ['since the first price of a coin', 0.3, 100_000, 300, 0.3, '0% +900% +9,900% +99,900% +999,900% +9,999,900%'],
  ['a coin that is gone', 0.004, 90, 400, 80, '-99.99% -99.97% -99.90% -99.70% -99.00% -97.00% -90.00% -70.00% 0.00%'],
  // Here a step that fits the prices would leave only +100,000,000 %: the others are no multiples of 1,000.
  [
    'far above the base',
    1000,
    100_000,
    400,
    0.05,
    '+1,999,900% +4,999,900% +9,999,900% +19,999,900% +49,999,900% +99,999,900% +199,999,900%',
  ],
  ['more than two powers of ten in one spacing', 0.002, 99_000, 150, 0.01, '0% +99,900% +99,999,900%'],
])('on a logarithm: %s', (_, min, max, height, base, texts) => {
  expect(textsOf(new PriceAxis({ min, max }, height, logarithm), base).join(' ')).toBe(texts);
});

test('an index is always the percentage and 100', () => {
  expect(indexOf(101.24, 93.39)).toBeCloseTo(108.405610879, 9);
  expect(indexOf(-36.98, 18.27)).toBeCloseTo(-202.40831965, 9);
  expect([90, 93.39, 5000].map((price) => indexOf(price, 93.39) - percentOf(price, 93.39))).toEqual(
    [100, 100, 100].map((each) => expect.closeTo(each, 9)),
  );
});

test.each([
  ['a week', 90, 112, 400, 100, '90 95 100 105 110'],
  ['a base that is not round', 90, 105, 300, 93.39, '100 105 110'],
  [
    'a step below one',
    99.9,
    100.1,
    400,
    100,
    '99.90 99.92 99.94 99.96 99.98 100.00 100.02 100.04 100.06 100.08 100.10',
  ],
  ['ten dollars of a coin', 64_000, 64_010, 400, 64_210, '99.674 99.676 99.678 99.680 99.682 99.684 99.686 99.688'],
  ['prices below 0', -50, 30, 400, 20.11, '-200 -150 -100 -50 0 50 100'],
  ['ten years', 370, 100_000, 400, 370, '5,000 10,000 15,000 20,000 25,000'],
])('an index of %s', (_, min, max, height, base, texts) => {
  expect(indexTextsOf(new PriceAxis({ min, max }, height), base).join(' ')).toBe(texts);
});

test.each([
  ['the ticks of prices', 60, 185, 500, 100, '60 70 80 90 100 120 140 160 180'],
  ['a quiet week', 97, 104, 500, 100, '97 98 99 100 101 102 103 104'],
  ['ten years', 370, 100_000, 400, 370, '100 200 500 1,000 2,000 5,000 10,000 20,000'],
])('an index on a logarithm: %s', (_, min, max, height, base, texts) => {
  expect(indexTextsOf(new PriceAxis({ min, max }, height, logarithm), base).join(' ')).toBe(texts);
});

test('a tick stands at its price', () => {
  const { prices } = percentTicks(new PriceAxis({ min: 90, max: 105 }, 300), 93.39, SPACING);
  expect(prices[1]).toBeCloseTo(98.0595, 9);
});

test.each([null, logarithm])('as far apart as asked for', (scale) => {
  const { prices } = percentTicks(new PriceAxis({ min: 89, max: 112 }, 400, scale), 100, 100);
  expect(prices.map((price) => percentText(percentOf(price, 100), 0, 'en'))).toEqual(['-10%', '0%', '+10%']);
});

test('a logarithm of a module that gives other numbers than it should', () => {
  const ticksOf = (ticks: number[]) =>
    percentTicks(new PriceAxis({ min: 90, max: 112 }, 400, { ...logarithm, ticks: () => ticks }), 100, SPACING);
  expect(ticksOf([NaN, -Infinity, -11, -2.5, 0, 13, Infinity])).toEqual({ prices: [97.5, 100], digits: 1 });
  expect([[0.1 + 0.2], [1e-30]].map((ticks) => ticksOf(ticks).digits)).toEqual([1, 20]);
  expect(ticksOf([])).toEqual({ prices: [], digits: 0 });
});

describe('40,000 random ranges', () => {
  const random = randomSource(20261225);
  /** As many between 1 and 10 as between 10 and 100. */
  const between = (from: number, to: number) => from * (to / from) ** random();
  const views: { axis: PriceAxis; base: number }[] = [];
  while (views.length < 40_000) {
    const min = between(0.001, 90_000);
    const max = min * (1 + between(1e-4, 100_000 / min - 1));
    views.push({
      axis: new PriceAxis({ min, max }, 150 + 900 * random(), views.length % 2 ? logarithm : null),
      base: min * between(1e-8, 1e6),
    });
  }
  /** The first ones that break a rule. */
  const broken = (rule: (view: { axis: PriceAxis; base: number }) => boolean) =>
    views.filter((view) => !rule(view)).slice(0, 3);

  test.each([percentTicks, indexTicks])(
    'never closer than the spacing, never none, and the base is among them if it is in the range',
    (ticks) => {
      // On a linear axis 100 need not be a multiple of the step.
      const skips = (axis: PriceAxis) => ticks === indexTicks && !axis.logarithm;
      const right = ({ axis, base }: { axis: PriceAxis; base: number }) => {
        const { prices } = ticks(axis, base, SPACING);
        const apart = prices.every((price, i) => i === 0 || axis.y(prices[i - 1]!) - axis.y(price) >= SPACING - 1e-6);
        return (
          apart &&
          prices.length > 0 &&
          (prices.includes(base) || skips(axis) || base < axis.range.min || base > axis.range.max)
        );
      };
      expect(broken(right)).toEqual([]);
    },
  );

  test('no two have the same text', () => {
    const different = (texts: string[]) => new Set(texts).size === texts.length;
    expect(broken(({ axis, base }) => different(textsOf(axis, base)) && different(indexTextsOf(axis, base)))).toEqual(
      [],
    );
  });

  test('moving the range changes no tick that is in both', () => {
    const same = ({ axis, base }: { axis: PriceAxis; base: number }) => {
      const { min, max } = axis.range;
      const factor = 1 + 0.2 * random();
      // A linear axis keeps its size when it moves, a logarithm its ratio.
      const moved = axis.with({
        range: { min: min * factor, max: axis.logarithm ? max * factor : max + min * (factor - 1) },
      });
      const inBoth = (price: number) => price > moved.range.min * (1 + 1e-9) && price < max * (1 - 1e-9);
      const [before, after] = [axis, moved].map((each) => percentTicks(each, base, SPACING).prices.filter(inBoth));
      return String(before) === String(after);
    };
    expect(broken(same)).toEqual([]);
  });
});
