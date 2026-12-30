import { expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { FormatFailure, priceFormat } from '../../../src/chart/price-format.ts';
import type { ChartOptions } from '../../../src/types.ts';

const write = (priceAxis: ChartOptions['priceAxis'], price = 1234.5, locale = 'de') =>
  priceFormat(resolveConfig({ priceAxis }), 0.01, locale)(price);

test('a price without a format of the page is in the language of the chart, also without an axis', () => {
  expect(write(undefined)).toBe('1.234,50');
  expect(write(false)).toBe('1.234,50');
});

test('the page gets a price with the decimals of the symbol, without a float error, and may return anything', () => {
  const own = (price: number, tickSize: number) =>
    priceFormat(resolveConfig({ priceAxis: { format: String } }), tickSize, 'de')(price);
  expect(own(0.123456789, 0.01)).toBe('0.12');
  // As a crosshair counts it.
  expect(own(Math.round(95.07 / 0.01) * 0.01, 0.01)).toBe('95.07');
  expect([own(10_057 * 0.05, 0.05), own(3 * 1e-8, 1e-8), own(1234.4, 1)]).toEqual(['502.85', '3e-8', '1234']);
  expect(write({ format: ((price: number) => price * 2) as never }, 21)).toBe('42');
});

test('the page gets the same price as a chart without a format writes, also half way between two ticks', () => {
  const prices = [98.785, 1.005, -1.005, 172.345, 1_234_567.895];
  const format = (price: number) => price.toLocaleString('en-US', { minimumFractionDigits: 2 });
  expect(prices.map((price) => write({ format }, price))).toEqual(['98.79', '1.01', '-1.01', '172.35', '1,234,567.90']);
  expect(prices.map((price) => write(undefined, price, 'en-US'))).toEqual(
    prices.map((price) => write({ format }, price)),
  );
});

test('the page never gets -0, which Intl would write as "-0"', () => {
  const { format } = new Intl.NumberFormat('en-US');
  expect([-0.004, -0, -0.006].map((price) => write({ format }, price))).toEqual(['0', '0', '-0.01']);
});

test('before the symbol is there the page gets the price as it is, without a float error', () => {
  const own = (price: number) => priceFormat(resolveConfig({ priceAxis: { format: String } }), undefined, 'de')(price);
  expect([own(1.0847), own(0.00002145), own(0.1 + 0.2), own(100)]).toEqual(['1.0847', '0.00002145', '0.3', '100']);
  expect(priceFormat(resolveConfig({}), undefined, 'de')(1.0847)).toBe('1,0847');
});

test('an error of the page keeps its cause and its reason', () => {
  const cause = new Error('no such currency');
  const format = () => {
    throw cause;
  };
  let thrown: unknown;
  try {
    write({ format });
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(FormatFailure);
  expect(thrown).toMatchObject({ message: 'no such currency', cause, usual: '1.234,50' });
});
