import { describe, expect, it, vi } from 'vitest';
import { fromZoned, toZoned } from '../../../src/scale/time-zone.ts';

const NY = 'America/New_York';
const utc = Date.UTC;
const HOUR = 3_600_000;

describe('toZoned and fromZoned', () => {
  it('follows daylight saving time', () => {
    expect(toZoned(utc(2026, 0, 15, 14, 30), NY)).toBe(utc(2026, 0, 15, 9, 30)); // winter, UTC-5
    expect(toZoned(utc(2026, 6, 15, 13, 30), NY)).toBe(utc(2026, 6, 15, 9, 30)); // summer, UTC-4
    expect(fromZoned(utc(2026, 2, 9, 9, 30), NY)).toBe(utc(2026, 2, 9, 13, 30)); // the Monday after clocks change
    expect(fromZoned(utc(2026, 2, 6, 9, 30), NY)).toBe(utc(2026, 2, 6, 14, 30)); // the Friday before
  });

  it('handles a change in the middle of a UTC hour', () => {
    // St. John's moves from UTC-3:30 to UTC-2:30 at 05:30 UTC
    expect(toZoned(utc(2026, 2, 8, 5, 15), 'America/St_Johns')).toBe(utc(2026, 2, 8, 1, 45));
    expect(toZoned(utc(2026, 2, 8, 5, 45), 'America/St_Johns')).toBe(utc(2026, 2, 8, 3, 15));
  });

  it.each([
    [NY, utc(2026, 2, 8), utc(2026, 10, 1)],
    ['Europe/London', utc(2026, 2, 29), utc(2026, 9, 25)],
    ['Australia/Lord_Howe', utc(2026, 9, 4), utc(2026, 3, 5)],
    ['Asia/Kolkata', utc(2026, 2, 8), utc(2026, 10, 1)],
  ])('round trips around clock changes in %s', (zone, ...days) => {
    for (const day of days) {
      for (let t = day - 24 * HOUR; t < day + 48 * HOUR; t += HOUR / 4) {
        const local = toZoned(t, zone);
        expect(toZoned(fromZoned(local, zone), zone)).toBe(local);
      }
    }
  });

  it.each([
    ['America/Havana', utc(2026, 2, 8, 0, 0), utc(2026, 2, 8, 5, 0)], // midnight is skipped
    [NY, utc(2026, 2, 8, 2, 30), utc(2026, 2, 8, 7, 30)],
    ['Europe/Warsaw', utc(2026, 2, 29, 2, 30), utc(2026, 2, 29, 1, 30)],
  ])('moves a skipped local time forward in %s', (zone, local, expected) => {
    expect(fromZoned(local, zone)).toBe(expected);
  });

  it.each([
    [NY, utc(2026, 10, 1, 1, 30), utc(2026, 10, 1, 5, 30)],
    ['Europe/Warsaw', utc(2026, 9, 25, 2, 30), utc(2026, 9, 25, 0, 30)],
  ])('takes the earlier instant of a repeated local time in %s', (zone, local, expected) => {
    expect(fromZoned(local, zone)).toBe(expected);
  });

  it('a year of hours asks the browser at most 400 times, and never for UTC', () => {
    const asked = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    try {
      for (let hour = 0; hour < 8760; hour++) {
        toZoned(utc(2026, 0, 1, hour), 'America/Halifax');
      }
      expect(asked.mock.calls.length).toBeLessThanOrEqual(400);
      asked.mockClear();
      expect(toZoned(utc(2026, 0, 1, 7), 'UTC')).toBe(utc(2026, 0, 1, 7));
      expect(asked).not.toHaveBeenCalled();
    } finally {
      asked.mockRestore();
    }
  });

  it.each([false, true])('a month that has another offset, asked backwards: %s', async (backwards) => {
    vi.resetModules();
    const fresh = await import('../../../src/scale/time-zone.ts');
    // Morocco goes back by one hour for Ramadan.
    const times: [number, number][] = [
      [utc(2026, 1, 15, 1, 59), HOUR],
      [utc(2026, 1, 15, 2), 0],
      [utc(2026, 2, 22, 1, 59), 0],
      [utc(2026, 2, 22, 2), HOUR],
    ];
    for (const [time, offset] of backwards ? times.reverse() : times) {
      expect(fresh.toZoned(time, 'Africa/Casablanca')).toBe(time + offset);
    }
  });

  it('rejects an unknown timezone', () => {
    expect(() => toZoned(0, 'Mars/Olympus')).toThrow(RangeError);
    expect(() => fromZoned(0, 'Mars/Olympus')).toThrow(RangeError);
  });
});
