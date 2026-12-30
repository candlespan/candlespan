import { expect, test } from 'vitest';
import { readHours } from '../../../src/time/hours.ts';
import { sessionsOf } from '../../../src/time/sessions.ts';
import type { TradingHours } from '../../../src/types.ts';

const weekdays = (...sessions: string[]) => ({
  mon: sessions,
  tue: sessions,
  wed: sessions,
  thu: sessions,
  fri: sessions,
});
const market = (timezone: string, hours: TradingHours) => {
  const sessions = sessionsOf(readHours(hours), timezone);
  const texts = (all: readonly { start: number; end: number }[]) =>
    all.map(({ start, end }) => `${iso(start)} ${iso(end)}`);
  return {
    on: (date: string) => texts(sessions.on(Date.parse(date))),
    next: (time: string) => {
      const next = sessions.next(Date.parse(time));
      return next && `${iso(next.day).slice(0, 10)}: ${iso(next.start)}`;
    },
  };
};
const iso = (time: number) => new Date(time).toISOString().slice(0, 16);

const shares = market('America/New_York', {
  week: weekdays('09:30-16:00'),
  exceptions: { '2026-12-24': ['09:30-13:00'], '2026-12-25': [] },
});

test('Christmas in New York', () => {
  expect(shares.on('2026-12-24')).toEqual(['2026-12-24T14:30 2026-12-24T18:00']);
  expect(shares.on('2026-12-25')).toEqual([]);
  expect(shares.next('2026-12-24T17:59Z')).toBe('2026-12-24: 2026-12-24T14:30');
  expect(shares.next('2026-12-24T18:00Z')).toBe('2026-12-28: 2026-12-28T14:30');
});

test('the clock changes in New York and in Sydney', () => {
  const starts = (of: typeof shares, dates: string[]) => dates.map((date) => of.on(date)[0]!.slice(0, 16));
  expect(starts(shares, ['2026-03-06', '2026-03-09', '2026-10-30', '2026-11-02'])).toEqual([
    '2026-03-06T14:30',
    '2026-03-09T13:30',
    '2026-10-30T13:30',
    '2026-11-02T14:30',
  ]);
  const sydney = market('Australia/Sydney', { week: weekdays('10:00-16:00') });
  expect(starts(sydney, ['2026-04-02', '2026-04-07', '2026-10-02', '2026-10-05'])).toEqual([
    '2026-04-01T23:00',
    '2026-04-07T00:00',
    '2026-10-02T00:00',
    '2026-10-04T23:00',
  ]);
});

test('an evening belongs to the next day', () => {
  const futures = market('America/New_York', { week: weekdays('18:00-17:00') });
  expect(futures.next('2026-12-20T23:30Z')).toBe('2026-12-21: 2026-12-20T23:00');
  // In the hour of the break, on a Friday.
  expect(futures.next('2026-12-18T22:30Z')).toBe('2026-12-21: 2026-12-20T23:00');
});

test('a lunch break, and hours after midnight', () => {
  const tokyo = market('Asia/Tokyo', { week: weekdays('09:00-11:30', '12:30-15:30') });
  expect(tokyo.next('2026-12-21T03:00Z')).toBe('2026-12-21: 2026-12-21T03:30');
  const late = market('UTC', { week: { mon: ['20:00-26:00'] } });
  expect(late.next('2026-12-22T01:00Z')).toBe('2026-12-21: 2026-12-21T20:00');
});

test('closed for more than a year: no next one', () => {
  const day = 86_400_000;
  const dates = Array.from({ length: 400 }, (_, i) =>
    new Date(Date.UTC(2026, 11, 1) + i * day).toISOString().slice(0, 10),
  );
  const closed = market('UTC', {
    week: weekdays('09:00-10:00'),
    exceptions: Object.fromEntries(dates.map((date) => [date, []])),
  });
  expect(closed.next('2026-12-02T00:00Z')).toBeNull();
});
