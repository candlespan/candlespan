import { expect, test } from 'vitest';
import { toZoned } from '../../../src/scale/time-zone.ts';
import { isTime } from '../../../src/time/is-time.ts';

const [LAST, DAY] = [8.64e15, 864e5];

test('nanoseconds and what is no number are none', () => {
  for (const wrong of [1.79e18, -1.79e18, NaN, Infinity, '5', null, undefined, new Date(5)]) {
    expect(isTime(wrong), String(wrong)).toBe(false);
  }
  for (const fine of [0, -5.5, Date.UTC(2026, 0, 1)]) {
    expect(isTime(fine), String(fine)).toBe(true);
  }
});

test('each one can be written in every timezone, up to the last days that a Date can hold', () => {
  for (const sign of [1, -1]) {
    const [out, last] = [9, 9.01].map((days) => sign * (LAST - days * DAY)) as [number, number];
    expect([isTime(out), isTime(last)]).toEqual([false, true]);
    for (const zone of ['Asia/Tokyo', 'America/New_York']) {
      expect(new Date(toZoned(last, zone)).toJSON()).toBeTruthy();
    }
  }
  expect(() => toZoned(LAST - 2 * DAY, 'Asia/Tokyo')).toThrow(RangeError);
});
