import { expect, test } from 'vitest';
import { intervalMs, isCalendarInterval, isInterval, parseInterval } from '../../src/interval.ts';

test('parseInterval splits count and unit', () => {
  expect(parseInterval('15m')).toEqual({ count: 15, unit: 'm' });
  expect(parseInterval('1M').unit).toBe('M');
});

test('parseInterval rejects malformed intervals', () => {
  for (const bad of ['', 'm', '0m', '1.5h', '1d', '-1m', '1mm']) {
    expect(() => parseInterval(bad)).toThrow(RangeError);
  }
  expect(() => parseInterval('60')).toThrow(
    'Invalid interval: "60". It has to be a whole number and s, m, h, D, W or M, such as "1h" or "1D"',
  );
});

test('isInterval: a list with one in it is none, although it reads like one', () => {
  for (const no of [['1m'], { toString: () => '1m' }, 60, null, undefined, '60', '']) {
    expect(isInterval(no)).toBe(false);
  }
  expect(isInterval('15m')).toBe(true);
});

test('intervalMs', () => {
  expect(intervalMs('30s')).toBe(30_000);
  expect(intervalMs('1m')).toBe(60_000);
  expect(intervalMs('4h')).toBe(14_400_000);
  expect(intervalMs('1D')).toBe(86_400_000);
  expect(intervalMs('2W')).toBe(14 * 86_400_000);
  expect(intervalMs('1M')).toBe(30 * 86_400_000);
});

test('isCalendarInterval is true for D, W and M only', () => {
  for (const yes of ['1D', '1W', '1M'] as const) {
    expect(isCalendarInterval(yes)).toBe(true);
  }
  for (const no of ['1s', '1m', '1h'] as const) {
    expect(isCalendarInterval(no)).toBe(false);
  }
});

test('a text is read once, for a picture asks for it with each point', () => {
  expect(parseInterval('7h')).toBe(parseInterval('7h'));
  expect(parseInterval('7h')).toEqual({ count: 7, unit: 'h' });
});
