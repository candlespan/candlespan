import { expect, test } from 'vitest';
import { beginsAt, usesOf } from '../../../src/run/uses.ts';
import { scriptBars } from '../../helpers/scripts/program.ts';

test.each([
  ['bar.hour', 'day'],
  ["bar['newWeek']", 'week'],
  ['({ close, newDay }) => close', 'day'],
  ['bar\n  ?.weekday', 'week'],
  ['bar.newDay || bar.newMonth', 'month'],
  ['const todays = hourly + updated', null],
  ['', null],
])('%s', (text, unit) => {
  expect(usesOf(text)).toEqual({ unit, volume: false });
});

test('the volume', () => {
  expect(usesOf('({ volume }) => volume')).toEqual({ unit: null, volume: true });
  expect(usesOf('volumes').volume).toBe(false);
});

test('a day begins at a bar that has one before it', () => {
  const bars = scriptBars(5).map((bar, i) => ({ ...bar, newDay: i === 0 || i === 3 }));
  expect([0, 1, 3, 4].map((from) => beginsAt(bars, from, 'day'))).toEqual([3, 3, 3, -1]);
});
