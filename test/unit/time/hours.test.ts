import { expect, test } from 'vitest';
import { checkHours, readHours, weekFromSunday } from '../../../src/time/hours.ts';
import type { TradingHours } from '../../../src/types.ts';

const HOUR = 3_600_000;
const monday = (text: string) => {
  const hours = { week: { mon: [text] } };
  expect(checkHours(hours)).toBeNull();
  const [session] = readHours(hours).week.get(1)!;
  return [session!.start / HOUR, session!.end / HOUR];
};

test.each([
  ['09:30-16:00', 9.5, 16],
  ['18:00-17:00', -6, 17],
  ['17:00-17:00', -7, 17],
  ['00:00-00:00', 0, 24],
  ['00:00-24:00', 0, 24],
  ['09:00-25:30', 9, 25.5],
  ['25:00-26:00', 25, 26],
])('the session %s', (text, start, end) => expect(monday(text)).toEqual([start, end]));

// 09:05 as a part of an hour is no whole number of milliseconds, and a bar would not fit to it.
test('every minute of a day is a whole one', () => {
  for (let minute = 1; minute < 1440; minute++) {
    const clock = new Date(minute * 60_000).toISOString().slice(11, 16);
    const { week } = readHours({ week: { mon: [`00:00-${clock}`], tue: [`${clock}-24:00`] } });
    expect([week.get(1)![0]!.end, week.get(2)![0]!.start], clock).toEqual([minute * 60_000, minute * 60_000]);
  }
});

const session = (text: unknown, name = 'week.mon') =>
  `${name} has ${JSON.stringify(text)}, expected a session like "09:30-16:00"`;

test.each<[unknown, string]>([
  ...['9:30-16:00', '09:60-10:00', '09:00-34:00', '25:00-09:00', '48:00-49:00', 930, '09:30–16:00', null].map(
    (text): [unknown, string] => [{ week: { mon: [text] } }, session(text)],
  ),
  [{ week: { monday: ['09:30-16:00'] } }, 'week has no day "monday"'],
  [{ week: {} }, 'week has no session'],
  [{ week: { mon: [] } }, 'week has no session'],
  [{ week: { mon: '09:30-16:00' } }, 'week.mon is no list'],
  [{ week: { mon: ['12:30-15:30', '09:00-11:30'] } }, 'week.mon has "09:00-11:30" after a later one'],
  [{ week: { mon: ['09:00-12:00', '11:00-15:00'] } }, 'week.mon has "11:00-15:00" after a later one'],
  [{ week: { mon: ['09:00-10:00'] }, exceptions: { '2026-02-30': [] } }, 'exceptions has no date "2026-02-30"'],
  [{ week: { mon: ['09:00-10:00'] }, exceptions: { '25.12.2026': [] } }, 'exceptions has no date "25.12.2026"'],
  [{ week: { mon: ['09:00-10:00'] }, exceptions: { '2026-12-25': ['9'] } }, session('9', 'exceptions.2026-12-25')],
  [{ week: { mon: ['09:00-10:00'] }, exceptions: [] }, 'exceptions is no list of dates'],
  ['always', 'expected "24/7" or a week'],
  [null, 'expected "24/7" or a week'],
  [{ week: null }, 'expected "24/7" or a week'],
])('%j cannot be read', (hours, flaw) => expect(checkHours(hours)).toBe(flaw));

test('nothing is wrong with no hours, with a day that is undefined, and with sessions that touch', () => {
  expect(checkHours(undefined)).toBeNull();
  expect(checkHours({ week: { mon: ['09:00-11:30', '11:30-15:30'], tue: undefined } })).toBeNull();
});

test('24/7 has the whole of each day', () => {
  const { week } = readHours('24/7');
  expect([...week.values()]).toEqual(Array(7).fill([{ start: 0, end: 24 * HOUR }]));
});

test('how long the exceptions are known', () => {
  const until = (exceptions?: Record<string, string[]>) =>
    readHours({ week: { mon: ['09:00-10:00'] }, exceptions } as TradingHours).knownUntil;
  const after = (date: string) => new Date(until({ '2026-07-03': [], [date]: [] })).toISOString().slice(0, 10);
  expect([until(), until({}), readHours('24/7').knownUntil]).toEqual([-Infinity, Infinity, Infinity]);
  expect(after('2026-07-03')).toBe('2027-01-01');
  expect(after('2026-12-25')).toBe('2027-01-01');
  expect(after('2027-01-01')).toBe('2027-01-02');
  expect(after('2027-01-10')).toBe('2027-01-11');
  expect(after('2027-01-11')).toBe('2028-01-01');
});

test('a week begins on Sunday where that is a trading day and Saturday is none', () => {
  const day = ['10:00-15:00'];
  const night = ['18:00-17:00']; // of a Monday it begins on Sunday
  expect(weekFromSunday({ week: { sun: day, mon: day, tue: day, wed: day, thu: day } })).toBe(true);
  expect(weekFromSunday({ week: { sun: day, mon: day, sat: [] } })).toBe(true);
  const others: (TradingHours | undefined)[] = [
    undefined,
    '24/7',
    { week: { mon: night, tue: night, wed: night, thu: night, fri: night } },
    { week: { sun: [], mon: day } },
    { week: { sun: day, mon: day, sat: day } },
    {} as TradingHours, // of a page without types
  ];
  for (const hours of others) {
    expect(weekFromSunday(hours), JSON.stringify(hours)).toBe(false);
  }
});
