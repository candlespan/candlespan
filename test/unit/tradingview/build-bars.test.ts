import { expect, test } from 'vitest';
import { buildBars } from '../../../src/building/build-bars.ts';
import { periodStart } from '../../../src/building/periods.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import type { Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const M = 60_000;
const calendar = (session: string, timezone = 'America/New_York') => parseSession(session, undefined, timezone)!;
const iso = (time: number) => new Date(time).toISOString().slice(0, 16);

/** Starts of the bars built from one bar per `step`, in UTC. */
function starts(
  session: string,
  target: Interval,
  from: string,
  to: string,
  step = 30 * M,
  timezone?: string,
): string[] {
  const source = [];
  for (let time = Date.parse(from); time < Date.parse(to); time += step) {
    source.push(bar(time));
  }
  return buildBars(source, target, calendar(session, timezone)).map((b) => iso(b.time));
}

test('bars are counted from the start of the session', () => {
  expect(starts('0930-1600', '1h', '2026-01-07T00:00Z', '2026-01-08T00:00Z')).toEqual(
    [14, 15, 16, 17, 18, 19, 20].map((hour) => `2026-01-07T${hour}:30`),
  );
});

test('every session of a day restarts the count', () => {
  expect(starts('0930-1130,1300-1500', '1h', '2026-01-07T00:00Z', '2026-01-08T00:00Z')).toEqual(
    ['14:30', '15:30', '18:00', '19:00'].map((time) => `2026-01-07T${time}`),
  );
  // The last bar of a session may be short.
  expect(starts('0930-1130,1300-1500', '90m', '2026-01-07T00:00Z', '2026-01-08T00:00Z')).toEqual(
    ['14:30', '16:00', '18:00', '19:30'].map((time) => `2026-01-07T${time}`),
  );
});

const hours = (day: string, list: number[]) => list.map((hour) => `${day}T${String(hour).padStart(2, '0')}:00`);

// New York goes from UTC-5 to UTC-4 at 07:00 UTC on March 8, and back at 06:00 UTC on November 1.
test('the 23 hour day: the skipped hour has no bar and later bars follow the exchange clock', () => {
  const spring = (target: Interval, step?: number) =>
    starts('24x7', target, '2026-03-08T05:00Z', '2026-03-09T04:00Z', step);
  expect(spring('1h')).toHaveLength(23);
  // 00, 04, 08 ... on the clock.
  expect(spring('4h')).toEqual(hours('2026-03-08', [5, 8, 12, 16, 20]).concat('2026-03-09T00:00'));
  // The clock never shows 02:00, so that bar starts at 03:00, right after the jump.
  expect(spring('2h').slice(0, 3)).toEqual(hours('2026-03-08', [5, 7, 8]));
  // 00:00, 00:45, 01:30, then 03:00: the bar of 02:15 was skipped as a whole.
  expect(spring('45m', 15 * M).slice(0, 5)).toEqual(
    ['05:00', '05:45', '06:30', '07:00', '07:45'].map((t) => `2026-03-08T${t}`),
  );
});

test('the 25 hour day: a time that the clock shows twice starts a bar twice', () => {
  const autumn = (target: Interval, step?: number) =>
    starts('24x7', target, '2026-11-01T04:00Z', '2026-11-02T05:00Z', step);
  expect(autumn('1h')).toHaveLength(25);
  expect(autumn('15m', 15 * M)).toHaveLength(100);
  // 00:00 to 02:00 takes three hours.
  expect(autumn('2h').slice(0, 3)).toEqual(hours('2026-11-01', [4, 7, 9]));
  expect(autumn('4h').slice(0, 3)).toEqual(hours('2026-11-01', [4, 9, 13]));
  // 00:45, 01:30, then the clock goes back to 01:00: the bar stays open until 01:30 shows again.
  expect(autumn('45m', 15 * M).slice(1, 5)).toEqual(['04:45', '05:30', '06:30', '07:15'].map((t) => `2026-11-01T${t}`));
});

test('an overnight session that contains the change', () => {
  const spring = starts('1700-1600', '4h', '2026-03-07T00:00Z', '2026-03-10T00:00Z');
  // Sunday 17:00, 21:00, Monday 01:00 ... in summer time already: the change was at 02:00 on Sunday.
  expect(spring.slice(0, 3)).toEqual(['2026-03-08T21:00', '2026-03-09T01:00', '2026-03-09T05:00']);
  // A session that trades through the change: 17:00, 21:00, 01:00, 05:00 on the clock.
  expect(starts('1700-1600:1', '4h', '2026-03-07T00:00Z', '2026-03-09T00:00Z')).toEqual([
    '2026-03-07T22:00',
    '2026-03-08T02:00',
    '2026-03-08T06:00',
    '2026-03-08T09:00',
    '2026-03-08T13:00',
    '2026-03-08T17:00',
  ]);
});

test('a day that starts with the change keeps the bars on the clock', () => {
  // Santiago goes from 24:00 to 01:00 on September 6, 2026.
  expect(starts('24x7', '4h', '2026-09-06T04:00Z', '2026-09-07T03:00Z', 30 * M, 'America/Santiago')).toEqual(
    hours('2026-09-06', [4, 7, 11, 15, 19, 23]),
  );
});

test('open, high, low, close and volume', () => {
  const start = Date.parse('2026-01-07T14:30Z');
  const source = [
    { time: start, open: 10, high: 12, low: 9, close: 11, volume: 5 },
    { time: start + 30 * M, open: 11, high: 15, low: 10, close: 14 },
    { time: start + 60 * M, open: 14, high: 14, low: 7, close: 8, volume: NaN },
    { time: start + 90 * M, open: 8, high: 9, low: 8, close: 9, volume: 3 },
    { time: start + 120 * M, open: 9, high: 9, low: 9, close: 9 },
  ];
  const copy = structuredClone(source);
  expect(buildBars(source, '2h', calendar('0930-1600'))).toStrictEqual([
    { time: start, open: 10, high: 15, low: 7, close: 9, volume: 8 },
    { time: start + 120 * M, open: 9, high: 9, low: 9, close: 9 },
  ]);
  expect(source).toEqual(copy);
});

test('closed of a small bar says nothing about the built one', () => {
  const small = [0, 1, 2].map((minute) => bar(minute * M));
  small[0]!.closed = true;
  expect(buildBars(small, '3m', calendar('24x7'))).toStrictEqual([bar(0)]);
});

const day = (date: string) => Date.parse(`${date}T00:00Z`);
const days = (...dates: string[]) => dates.map((date) => bar(day(date)));

test('weeks', () => {
  const source = days('2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-13', '2026-01-16');
  const weeks = [day('2026-01-05'), day('2026-01-12')]; // January 12 was a holiday
  expect(buildBars(source, '1W', calendar('0930-1600')).map((b) => b.time)).toEqual(weeks);
  expect(buildBars(source, '1W', null).map((b) => b.time)).toEqual(weeks);
});

test('weeks start on the first day in the session', () => {
  const start = (session: string, date: string) => iso(periodStart(day(date), '1W', calendar(session))!);
  expect(start('1;1700-1600', '2026-01-04')).toBe('2026-01-04T00:00'); // Sunday
  expect(start('1;1700-1600', '2026-01-10')).toBe('2026-01-04T00:00');
  expect(start('0900-1630;6', '2026-01-08')).toBe('2026-01-02T00:00'); // Friday
  expect(start('0900-1630;7', '2026-01-09')).toBe('2026-01-03T00:00');
  expect(start('0900-1630;7', '1962-01-04')).toBe('1961-12-30T00:00'); // before 1970
});

test('months', () => {
  const start = (date: string, target: Interval) => iso(periodStart(day(date), target, null)!).slice(0, 10);
  expect(start('2026-08-31', '1M')).toBe('2026-08-01');
  expect(start('2026-08-31', '3M')).toBe('2026-07-01');
  expect(start('2026-08-31', '12M')).toBe('2026-01-01');
  // Counted from January, so the last bar of the year is short.
  expect(start('2026-12-31', '5M')).toBe('2026-11-01');
  expect(start('2027-01-01', '5M')).toBe('2027-01-01');
  // Longer than a year.
  expect(start('2027-08-31', '24M')).toBe('2026-01-01');
});

test('a time outside every session has no period', () => {
  expect(periodStart(Date.parse('2026-01-07T13:00Z'), '15m', calendar('0930-1600'))).toBeNull();
  expect(periodStart(Date.parse('2026-01-07T15:00Z'), '15m', null)).toBeNull();
  expect(buildBars([bar(Date.parse('2026-01-07T13:00Z'))], '15m', calendar('0930-1600'))).toEqual([]);
});
