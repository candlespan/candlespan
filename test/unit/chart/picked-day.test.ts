import { expect, test } from 'vitest';
import { OlderBars } from '../../../src/chart/older-bars.ts';
import { percent } from '../../../src/scale/percent.ts';
import { pickedDay } from '../../../src/scale/picked-day.ts';
import { bar } from '../../helpers/bars.ts';

const at = (...times: string[]) => times.map((time) => bar(Date.parse(time)));
const days = at('2026-03-11', '2026-03-12', '2026-03-13', '2026-03-16');
const daily = { bars: days, complete: false, interval: '1D', timezone: 'America/New_York' } as const;

test('there, and before the first bar of all', () => {
  expect(pickedDay('2026-03-14', daily)).toBe(2);
  expect(pickedDay('2026-03-12', daily)).toBe(0);
  expect(pickedDay('2026-03-01', { ...daily, complete: true })).toBe(0);
  // One that is still to come begins with the last bar.
  expect(pickedDay('2030-01-01', daily)).toBe(3);
});

test('not loaded yet', () => {
  expect(pickedDay('2026-03-01', daily)).toBeNull();
  expect(pickedDay('2026-03-11', daily)).toBeNull();
  for (const complete of [false, true]) {
    expect(pickedDay('2026-03-12', { ...daily, bars: [], complete })).toBeNull();
  }
});

test('the clock of the exchange', () => {
  const bars = at('2026-03-11T19:50Z', '2026-03-11T19:55Z', '2026-03-12T13:30Z');
  expect(pickedDay('2026-03-12', { ...daily, bars, interval: '5m' })).toBe(1);
  // There the day has begun at 15:00 UTC.
  expect(pickedDay('2026-03-12', { ...daily, bars, interval: '5m', timezone: 'Asia/Tokyo' })).toBeNull();
});

test('a week that begins on Sunday', () => {
  const weekly = { ...daily, bars: at('2026-03-01', '2026-03-08'), interval: '1W' } as const;
  expect(pickedDay('2026-03-08', { ...weekly, fromSunday: true })).toBe(0);
  expect(pickedDay('2026-03-08', weekly)).toBeNull();
});

test('five pages for a day, and what a reload has to reach', () => {
  const older = new OlderBars();
  const chosen = { labels: percent, since: '2026-03-01' } as const;
  const page = (first: string, own = chosen) => older.pick(own, { ...daily, bars: at(first, '2026-03-16') });
  const loads = ['2026-03-10', '2026-03-09', '2026-03-08', '2026-03-07', '2026-03-06'].map((first) => page(first));
  expect([loads, older.base]).toEqual([Array(5).fill('loading'), Infinity]);
  expect([page('2026-03-05'), page('2026-03-05'), older.base]).toEqual(['missed', 'missed', Infinity]);
  // By scrolling.
  expect([page('2026-02-28'), older.base]).toEqual([0, Date.parse('2026-02-28')]);
  expect(page('2026-02-28', { ...chosen, since: '2026-02-01' } as never)).toBe('loading');
});

test('a day costs nothing while prices are chosen', () => {
  const older = new OlderBars();
  for (const chosen of [{ since: '2026-03-14' }, { labels: undefined, since: '2026-03-01' }, { labels: percent }]) {
    expect([older.pick(chosen, daily), older.base]).toEqual([null, Infinity]);
  }
});
