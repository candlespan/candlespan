// The date and the time that the form shows, and what they make of a point.
import { expect, test } from 'vitest';
import { clockOf, pointAtClock } from '../../../src/drawings/chart/clock.ts';
import { at, sceneOf, TIMES, type FrameOptions } from '../../helpers/drawings/frames.ts';

const point = (time: string, interval: '5m' | '1h' | '1D' = '1h') => ({ time: at(time), price: 50, interval });
/** Bars for each day from 1 December. */
const DAYS: FrameOptions = { interval: '1D', times: Array.from({ length: 27 }, (_, i) => Date.UTC(2026, 11, 1 + i)) };

test('the bar of a point, on the clock of the chart', () => {
  const scene = sceneOf();
  expect(clockOf(point('2026-12-24T17:00'), scene, 'UTC')).toEqual({ day: '2026-12-24', time: '17:00' });
  expect(clockOf(point('2026-12-24T17:00'), scene, 'Asia/Tokyo')).toEqual({ day: '2026-12-25', time: '02:00' });
  expect(clockOf(point('2026-12-24T17:35', '5m'), scene, 'UTC')).toEqual({ day: '2026-12-24', time: '17:00' });
  // A day begins at the exchange, and its date depends on no clock.
  expect(clockOf(point('2026-12-24T17:35', '5m'), sceneOf(DAYS), 'Asia/Tokyo')).toEqual({
    day: '2026-12-24',
    time: null,
  });
  // Before the bars it has only its own time.
  expect(clockOf(point('2020-01-02T09:35', '5m'), scene, 'UTC')).toEqual({ day: '2020-01-02', time: '09:35' });
});

test('a time that was typed goes to its bar', () => {
  const scene = sceneOf();
  const set = (day: string, time: string | null, timezone = 'UTC') => pointAtClock({ day, time }, 51, scene, timezone);
  expect(set('2026-12-24', '17:00')).toEqual({ time: at('2026-12-24T17:00'), price: 51, interval: '1h' });
  expect(set('2026-12-24', ' 9:59 ')?.time).toBe(at('2026-12-24T09:00'));
  expect(set('2026-12-25', '02:00', 'Asia/Tokyo')?.time).toBe(at('2026-12-24T17:00'));
  // Right of the last bar and before the first one.
  expect(set('2026-12-25', '10:00')?.time).toBe(at('2026-12-25T10:00'));
  expect(set('2020-01-02', '09:35')).toEqual({ time: at('2020-01-02T09:35'), price: 51, interval: '1h' });
  for (const time of ['25:00', '9', 'noon', '', '10:70']) {
    expect(set('2026-12-24', time)).toBeNull();
  }
  expect(set('', '10:00')).toBeNull();
  expect(pointAtClock({ day: '2026-12-24', time: null }, 51, sceneOf(DAYS), 'Asia/Tokyo')).toEqual({
    time: Date.UTC(2026, 11, 24),
    price: 51,
    interval: '1D',
  });
  expect(TIMES).toHaveLength(100);
});

test('bars of seconds: an hour of one digit is read with seconds and without them', () => {
  const scene = sceneOf({ interval: '1s' });
  const set = (time: string) => pointAtClock({ day: '2020-01-02', time }, 51, scene, 'UTC')?.time;
  for (const time of ['9:30:05', '09:30:05', ' 9:30:05 ']) {
    expect(set(time), time).toBe(at('2020-01-02T09:30:05'));
  }
  for (const time of ['9:30', '09:30']) {
    expect(set(time), time).toBe(at('2020-01-02T09:30'));
  }
  expect(set(':30')).toBe(at('2020-01-02T00:30'));
  for (const time of ['9:30:5', '9:3', '9:30:70', '19:3:05', '9']) {
    expect(set(time), time).toBeUndefined();
  }
});
