import { describe, expect, it } from 'vitest';
import {
  decimalsOf,
  formatPrice,
  formatValue,
  priceTicks,
  valueStep,
  writtenDecimals,
} from '../../../src/scale/price-labels.ts';

describe('price labels', () => {
  it('writes a price like Intl, also the second time and after many others', () => {
    const usual = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const prices = Array.from({ length: 2500 }, (_, i) => i * 1.37);
    for (const price of [...prices, ...prices]) {
      expect(formatPrice(price, 0.01, 'en-US')).toBe(usual.format(price));
    }
    expect([formatPrice(1.5, 0.01, 'de-DE'), formatPrice(1.5, 0.001, 'en-US'), formatPrice(-0, 0.01, 'en-US')]).toEqual(
      ['1,50', '1.500', '0.00'],
    );
  });

  it('counts decimals', () => {
    expect([0.01, 0.25, 1, 5, 1e-8].map(decimalsOf)).toEqual([2, 2, 0, 0, 8]);
    // No browser formats more than 20 everywhere.
    expect(decimalsOf(1e-25)).toBe(20);
  });

  it('picks round steps that are multiples of the tick size', () => {
    expect(priceTicks({ min: 169, max: 177 }, 200, 0.01)).toEqual([170, 172, 174, 176]);
    expect(priceTicks({ min: 0, max: 1 }, 200, 0.25)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(priceTicks({ min: 0, max: 5e-8 }, 200, 1e-8)).toEqual([0, 1e-8, 2e-8, 3e-8, 4e-8, 5e-8]);
  });

  it('is not moved off round steps or off the ends by a float error', () => {
    // One range for each place where it could decide.
    expect(priceTicks({ min: 0.001221, max: 0.001561 }, 400, 1e-6)).toEqual([
      0.00125, 0.0013, 0.00135, 0.0014, 0.00145, 0.0015, 0.00155,
    ]);
    expect(priceTicks({ min: 0.15, max: 0.6 }, 200, 0.01)).toEqual([0.2, 0.3, 0.4, 0.5, 0.6]);
    expect(priceTicks({ min: 0.07, max: 0.09 }, 200, 0.01)).toEqual([0.07, 0.08, 0.09]);
    expect(priceTicks({ min: 0.09, max: 0.14 }, 200, 0.01)).toEqual([0.09, 0.1, 0.11, 0.12, 0.13, 0.14]);
  });

  it('stays inside a negative range and a range narrower than one tick', () => {
    const negative = priceTicks({ min: -42, max: -18 }, 200, 0.01);
    expect(negative.length).toBeGreaterThan(0);
    for (const v of negative) {
      expect(v >= -42 && v <= -18).toBe(true);
    }
    expect(priceTicks({ min: 1.001, max: 1.002 }, 200, 0.01).length).toBeLessThanOrEqual(1);
    expect(priceTicks({ min: 0.999, max: 1.001 }, 200, 0.01)).toEqual([1]);
  });

  it('never steps below one tick', () => {
    expect(priceTicks({ min: 100, max: 100 + 1e-10 }, 400, 0.25)).toEqual([100]);
  });

  it('returns nothing for a plot or range without size', () => {
    expect(priceTicks({ min: 1, max: 2 }, 0, 0.01)).toEqual([]);
    expect(priceTicks({ min: 1, max: 1 }, 200, 0.01)).toEqual([]);
    expect(priceTicks({ min: -Infinity, max: 1 }, 200, 0.01)).toEqual([]);
    expect(priceTicks({ min: -1e308, max: 1e308 }, 200, 0.01)).toEqual([]);
  });

  it('gives up on numbers too large to count in, instead of never ending', () => {
    expect(priceTicks({ min: 1e12, max: 1e12 + 1e-3 }, 400, 1e-8)).toEqual([]);
    expect(priceTicks({ min: -1e12 - 1e-3, max: -1e12 }, 400, 1e-8)).toEqual([]);
  });

  it('the step of an axis without a tick size', () => {
    expect(valueStep({ min: 0, max: 100 }, 0)).toBe(0.1);
    expect(valueStep({ min: 0, max: 100 }, 1)).toBe(1);
    expect(valueStep({ min: 0, max: 0.5 }, 0)).toBe(0.0001);
  });

  it('formats with the tick size decimals', () => {
    expect(formatPrice(173.6, 0.01, 'en-US')).toBe('173.60');
    expect(formatPrice(0.00001234, 1e-8, 'en-US')).toBe('0.00001234');
  });

  it('rounds nothing away while nobody knows the tick size, and hides the float error', () => {
    for (const format of [formatPrice, formatValue]) {
      expect(format(1.0847, undefined, 'en-US')).toBe('1.0847');
      expect(format(0.00002145, undefined, 'en-US')).toBe('0.00002145');
      expect(format(0.1 + 0.2, undefined, 'en-US')).toBe('0.3');
      expect(format(67_123.45, undefined, 'de-DE')).toBe('67.123,45');
      expect(format(100, undefined, 'en-US')).toBe('100');
      expect(format(-0, undefined, 'en-US')).toBe('0');
    }
  });

  it('formats a value with two decimals more', () => {
    expect(formatValue(1234.5, 0.01, 'de-DE')).toBe('1.234,5000');
  });

  it('gives a negative number that is written as zero no sign', () => {
    const values = [-0.00001, -0.00004, -0, 0.00001, -0.00005];
    expect(values.map((value) => formatValue(value, 0.01, 'en-US'))).toEqual([
      '0.0000',
      '0.0000',
      '0.0000',
      '0.0000',
      '-0.0001',
    ]);
    expect([-0.004, -0.006].map((price) => formatPrice(price, 0.01, 'en-US'))).toEqual(['0.00', '-0.01']);
  });

  it('rounds a half away from zero, also where the binary number is a little less', () => {
    expect([98.785, 1.005, -1.005].map((price) => formatPrice(price, 0.01, 'en-US'))).toEqual([
      '98.79',
      '1.01',
      '-1.01',
    ]);
    expect(formatPrice(NaN, 0.01, 'en-US')).toBe('NaN');
  });
});

it('all decimals of a price, also of a high one, and none of the float error', () => {
  const prices = [0, 5, 1200, 102.505, 65432.123456, -1234567.891, 0.1 + 0.2, 1.5e-7, 1e21, 1000.1 + 2000.2];
  expect(prices.map(writtenDecimals)).toEqual([0, 0, 0, 3, 6, 3, 1, 8, 0, 1]);
  // Those of a very low one too, and only some of an average.
  expect([0.00000012345, 100 / 3, 65432 / 3].map(writtenDecimals)).toEqual([11, 7, 5]);
});
