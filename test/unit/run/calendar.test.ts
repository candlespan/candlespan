import { expect, test } from 'vitest';
import { calendarOf } from '../../../src/run/calendar.ts';
import { toZoned } from '../../../src/scale/time-zone.ts';

const MINUTE = 60_000;
const at = (text: string) => Date.parse(`${text}Z`);
/** The calendar of a bar after another one, in New York and of a minute if nothing else is said. */
const of = (time: string, before = '', zone = 'America/New_York', interval = '1m') =>
  calendarOf(zone, interval)(at(time), before ? at(before) : NaN);

test('a bar has date, hour, minute and weekday of the exchange, and the first one begins a day, a week and a month', () => {
  expect(of('2026-12-25T14:30')).toEqual({
    date: '2026-12-25',
    hour: 9,
    minute: 30,
    weekday: 5,
    newDay: true,
    newWeek: true,
    newMonth: true,
  });
  expect(of('2026-12-25T14:31', '2026-12-25T14:30')).toMatchObject({
    minute: 31,
    newDay: false,
    newWeek: false,
    newMonth: false,
  });
});

test('the clocks change: an hour is missing in March and there twice in November, and there is one new day', () => {
  expect(of('2026-03-08T06:59', '2026-03-08T06:58')).toMatchObject({ hour: 1, minute: 59, newDay: false });
  expect(of('2026-03-08T07:00', '2026-03-08T06:59')).toMatchObject({ hour: 3, minute: 0, newDay: false });
  expect(of('2026-11-01T05:30', '2026-11-01T05:29')).toMatchObject({ hour: 1, minute: 30, newDay: false });
  expect(of('2026-11-01T06:30', '2026-11-01T06:29')).toMatchObject({ hour: 1, minute: 30, newDay: false });
  // This day has no midnight.
  expect(of('2018-11-04T03:00', '2018-11-04T02:59', 'America/Sao_Paulo')).toMatchObject({
    date: '2018-11-04',
    hour: 1,
    newDay: true,
  });
});

test.each([
  ['Asia/Kathmandu', '2026-05-05T00:00', 5, 45],
  ['Australia/Lord_Howe', '2026-06-05T00:00', 10, 30],
  ['Australia/Lord_Howe', '2026-12-05T00:00', 11, 0],
  ['UTC', '2026-12-05T00:00', 0, 0],
])('%s at %s UTC: %i:%i', (zone, time, hour, minute) => {
  expect(of(time, '', zone)).toMatchObject({ hour, minute });
});

test('a holiday on Monday: the week begins on Tuesday. A year ends on Thursday: a new month, no new week', () => {
  expect(of('2026-01-20T15:00', '2026-01-16T20:59')).toMatchObject({
    weekday: 2,
    newDay: true,
    newWeek: true,
    newMonth: false,
  });
  expect(of('2027-01-01T15:00', '2026-12-31T20:59')).toMatchObject({
    weekday: 5,
    newDay: true,
    newWeek: false,
    newMonth: true,
  });
  // The same weekday and the same day of the month, later.
  expect(of('2026-01-27T15:00', '2026-01-20T15:00')).toMatchObject({ newDay: true, newWeek: true });
  expect(of('2027-01-20T15:00', '2026-01-20T15:00')).toMatchObject({ newDay: true, newMonth: true });
  expect([of('2026-12-27T15:00').weekday, of('2026-12-28T15:00').weekday]).toEqual([7, 1]);
});

test.each(['Asia/Tokyo', 'America/New_York'])(
  'bars of a day and longer have the date of their day, in %s too',
  (zone) => {
    for (const interval of ['1D', '1W', '3M']) {
      expect(of('2026-12-24T00:00', '2026-12-23T00:00', zone, interval)).toEqual({
        date: '2026-12-24',
        hour: 0,
        minute: 0,
        weekday: 4,
        newDay: true,
        newWeek: false,
        newMonth: false,
      });
    }
  },
);

test('open around the clock: one new day in 1,440 minutes, at midnight there', () => {
  const calendar = calendarOf('America/New_York', '1m');
  const from = at('2026-06-10T00:00');
  const bars = Array.from({ length: 1440 }, (_, i) => calendar(from + i * MINUTE, from + (i - 1) * MINUTE));
  expect(bars.filter(({ newDay }) => newDay)).toEqual([
    expect.objectContaining({ date: '2026-06-10', hour: 0, minute: 0 }),
  ]);
});

test('as the clock of the chart says it, in many zones and years', () => {
  for (const zone of [
    'America/New_York',
    'Europe/London',
    'Australia/Lord_Howe',
    'Asia/Kolkata',
    'Pacific/Apia',
    'Africa/Casablanca',
  ]) {
    const calendar = calendarOf(zone, '1h');
    let before = NaN;
    for (let time = at('2024-01-01T00:00'); time < at('2027-01-01T00:00'); time += 75 * 7 * MINUTE) {
      const local = new Date(toZoned(time, zone));
      const { date, hour, minute, weekday } = calendar(time, before);
      const right = [
        local.toISOString().slice(0, 10),
        local.getUTCHours(),
        local.getUTCMinutes(),
        local.getUTCDay() || 7,
      ];
      if (`${[date, hour, minute, weekday]}` !== `${right}`) {
        expect([zone, time, date, hour, minute, weekday]).toEqual([zone, time, ...right]);
      }
      before = time;
    }
  }
});
