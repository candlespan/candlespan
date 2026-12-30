import { expect, test } from 'vitest';
import { toInterval, toResolution } from '../../../src/tradingview/resolution.ts';

test('reads resolutions', () => {
  const resolutions = ['1', '60', '90', '240', 'D', '1D', 'W', '3M', '1S'];
  expect(resolutions.map(toInterval)).toEqual(['1m', '1h', '90m', '4h', '1D', '1D', '1W', '3M', '1s']);
});

test('rejects ticks, ranges and junk', () => {
  expect(['5T', '100R', 'x', '', '0', '0D', '1H', '-1'].map(toInterval)).toEqual(Array(8).fill(null));
});

test('writes resolutions', () => {
  expect((['1m', '1h', '4h', '1D', '1s', '1W', '3M'] as const).map(toResolution)).toEqual([
    '1',
    '60',
    '240',
    '1D',
    '1S',
    '1W',
    '3M',
  ]);
});
