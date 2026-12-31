import { expect, test } from 'vitest';
import { parseSession } from '../../../src/tradingview/session.ts';

const NY = 'America/New_York';

/** Times carry their UTC offset: -05:00 is New York in winter, -04:00 in summer. */
function sessionAt(session: string, time: string, corrections?: string, timezone = NY): [string, string] | null {
  const found = parseSession(session, corrections, timezone)!.find(Date.parse(time));
  return found && [new Date(found.start).toISOString(), new Date(found.end).toISOString()];
}

const span = (start: string, end: string) => [start, end].map((time) => new Date(time).toISOString());

test('a plain session, with an exclusive end', () => {
  const wednesday = span('2026-01-07T09:30-05:00', '2026-01-07T16:00-05:00');
  expect(sessionAt('0930-1600', '2026-01-07T10:15-05:00')).toEqual(wednesday);
  expect(sessionAt('0930-1600', '2026-01-07T09:30-05:00')).toEqual(wednesday);
  expect(sessionAt('0930-1600', '2026-01-07T09:29:59-05:00')).toBeNull();
  expect(sessionAt('0930-1600', '2026-01-07T15:59:59-05:00')).toEqual(wednesday);
  expect(sessionAt('0930-1600', '2026-01-07T16:00-05:00')).toBeNull();
  expect(sessionAt('0930-1600', '2026-01-10T10:15-05:00')).toBeNull(); // Saturday
  expect(sessionAt('0930-1600', '2026-01-11T10:15-05:00')).toBeNull(); // Sunday
});

test('both sides of a daylight saving change', () => {
  expect(sessionAt('0930-1600', '2026-03-06T10:15-05:00')).toEqual(span('2026-03-06T14:30Z', '2026-03-06T21:00Z'));
  expect(sessionAt('0930-1600', '2026-03-09T10:15-04:00')).toEqual(span('2026-03-09T13:30Z', '2026-03-09T20:00Z'));
});

test('24x7', () => {
  expect(sessionAt('24x7', '2026-01-11T13:00Z', undefined, 'Etc/UTC')).toEqual(
    span('2026-01-11T00:00Z', '2026-01-12T00:00Z'),
  );
  // The day of a change has 23 hours.
  expect(sessionAt('24x7', '2026-03-08T13:00-04:00')).toEqual(span('2026-03-08T00:00-05:00', '2026-03-09T00:00-04:00'));
});

test('an overnight session starts on the day before', () => {
  expect(sessionAt('1700-1600', '2026-01-11T18:00-05:00')).toEqual(
    span('2026-01-11T17:00-05:00', '2026-01-12T16:00-05:00'),
  );
  expect(sessionAt('1700-1600', '2026-01-09T18:00-05:00')).toBeNull(); // Friday
  expect(sessionAt('1700-1700', '2026-01-11T18:00-05:00')).toEqual(
    span('2026-01-11T17:00-05:00', '2026-01-12T17:00-05:00'),
  );
});

test('0000-0000 is the whole day and not overnight', () => {
  expect(sessionAt('0000-0000', '2026-01-06T23:59-05:00')).toEqual(
    span('2026-01-06T00:00-05:00', '2026-01-07T00:00-05:00'),
  );
  expect(sessionAt('0000-0000', '2026-01-11T23:59-05:00')).toBeNull(); // Sunday
  expect(sessionAt('0000F-0000', '2026-01-11T23:59-05:00')).toEqual(
    span('2026-01-11T00:00-05:00', '2026-01-12T00:00-05:00'),
  );
});

test('a lunch break', () => {
  expect(sessionAt('0930-1130,1300-1500', '2026-01-07T13:05-05:00')).toEqual(
    span('2026-01-07T13:00-05:00', '2026-01-07T15:00-05:00'),
  );
  expect(sessionAt('0930-1130,1300-1500', '2026-01-07T12:00-05:00')).toBeNull();
});

test.each(['0900-1630|0900-1400:2', '0900-1400:2|0900-1630'])('%s: a part that names a day wins', (session) => {
  expect(sessionAt(session, '2026-01-12T15:00-05:00')).toBeNull(); // Monday
  expect(sessionAt(session, '2026-01-13T15:00-05:00')).toEqual(
    span('2026-01-13T09:00-05:00', '2026-01-13T16:30-05:00'),
  );
});

test('F moves a time to an earlier day', () => {
  const long = span('2026-01-09T19:00-05:00', '2026-01-12T19:00-05:00');
  expect(sessionAt('1900F3-1900:2', '2026-01-10T12:00-05:00')).toEqual(long);
  expect(sessionAt('1900F3-1900:2', '2026-01-13T12:00-05:00')).toBeNull(); // only Mondays
  expect(sessionAt('1900F-2350F', '2026-01-11T20:00-05:00')).toEqual(
    span('2026-01-11T19:00-05:00', '2026-01-11T23:50-05:00'),
  );
  expect(sessionAt('1000F6-1100F6:7', '2026-01-04T10:30-05:00')).toEqual(
    span('2026-01-04T10:00-05:00', '2026-01-04T11:00-05:00'),
  );
});

test('several sessions a day with different days and F', () => {
  const session = '1715F-0300,0915-1200,1300-1630:3456|1715F3-0300F2,0915-1200,1300-1630:2';
  expect(sessionAt(session, '2026-01-10T01:00-05:00')).toEqual(
    span('2026-01-09T17:15-05:00', '2026-01-10T03:00-05:00'),
  );
  expect(sessionAt(session, '2026-01-11T18:00-05:00')).toBeNull(); // Sunday
  expect(sessionAt(session, '2026-01-12T18:00-05:00')).toEqual(
    span('2026-01-12T17:15-05:00', '2026-01-13T03:00-05:00'),
  );
  expect(sessionAt(session, '2026-01-14T14:00-05:00')).toEqual(
    span('2026-01-14T13:00-05:00', '2026-01-14T16:30-05:00'),
  );
});

test('times above 2400 end on the next day', () => {
  expect(sessionAt('0930-2730', '2026-01-13T02:00-05:00')).toEqual(
    span('2026-01-12T09:30-05:00', '2026-01-13T03:30-05:00'),
  );
  expect(sessionAt('1700-4000:2', '2026-01-13T15:00-05:00')).toEqual(
    span('2026-01-12T17:00-05:00', '2026-01-13T16:00-05:00'),
  );
  // With F it is the day itself again.
  expect(sessionAt('4000F-4700F:2', '2026-01-12T17:00-05:00')).toEqual(
    span('2026-01-12T16:00-05:00', '2026-01-12T23:00-05:00'),
  );
});

test('first day of the week', () => {
  const firstDay = (session: string) => parseSession(session, undefined, NY)!.firstDay;
  expect(firstDay('1;0900-1630')).toBe(1);
  expect(firstDay('0900-1630;6')).toBe(6);
  expect(firstDay('0900-1630')).toBe(2);
  expect(firstDay('1;24x7')).toBe(1);
});

test('a correction replaces the sessions of its day', () => {
  const at = (time: string) => sessionAt('0930-1600', time, '1100-1300:20261127');
  expect(at('2026-11-27T12:00-05:00')).toEqual(span('2026-11-27T11:00-05:00', '2026-11-27T13:00-05:00'));
  expect(at('2026-11-27T10:00-05:00')).toBeNull();
  expect(at('2026-11-30T10:00-05:00')).toEqual(span('2026-11-30T09:30-05:00', '2026-11-30T16:00-05:00'));
});

test('corrections with several entries, dates and sessions', () => {
  const corrections = '1900F4-2350F4,1000-1845:20181113;1000-1400:20181116,20181114';
  const at = (time: string) => sessionAt('0930-1600', time, corrections);
  expect(at('2018-11-09T20:00-05:00')).toEqual(span('2018-11-09T19:00-05:00', '2018-11-09T23:50-05:00'));
  expect(at('2018-11-13T18:00-05:00')).toEqual(span('2018-11-13T10:00-05:00', '2018-11-13T18:45-05:00'));
  for (const day of ['14', '16']) {
    expect(at(`2018-11-${day}T15:00-05:00`)).toBeNull();
  }
  expect(at('2018-11-15T15:00-05:00')).not.toBeNull();
});

test('a correction opens a closed day', () => {
  expect(sessionAt('0930-1600', '2026-01-10T10:00-05:00', '0930-1200:20260110')).not.toBeNull(); // Saturday
});

test.each([
  '',
  'abc',
  '0930',
  '0930-1600,',
  '2560-2600',
  '0930-9999',
  '0930-1600:8',
  '0930-1600:0',
  '0930-1600F7',
  '0930-1600F', // ends before it starts
  '0930F-0930F', // ends when it starts
  '0930-1700#20240108/1000-1800',
  '0930-1700:23456#20240108/1000-1800:23456',
  '1;0930-1600;2',
  '8;0930-1600', // not a day of the week
  '0930-1600;8',
  '2:0930-1600',
  '0930-1600|1000-1600', // two answers for the same day
  '0930-1600:23|1000-1600:34',
])('not supported: "%s"', (session) => {
  expect(parseSession(session, undefined, NY)).toBeNull();
});

test.each([
  '1100-1300',
  '1100-1300:2026112',
  '1100-1300:202611270',
  '1100:20261127',
  'x:20261127',
  'x:1100-1300:20261127',
  '1100-1300:20261127;',
])('corrections that are not supported: "%s"', (corrections) => {
  expect(parseSession('0930-1600', corrections, NY)).toBeNull();
});

test('no corrections', () => {
  expect(parseSession('0930-1600', '', NY)).not.toBeNull();
});
