import { expect, test } from 'vitest';
import { fromZoned } from '../../../src/scale/time-zone.ts';
import { endOf, isDay, isOpen, lastBefore, startOf } from '../../../src/time/periods.ts';
import type { Interval } from '../../../src/types.ts';
import { numbers } from '../../helpers/numbers.ts';

const NY = 'America/New_York';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const utc = (text: string) => Date.parse(`${text}Z`);
const midnight = (date: string) => utc(`${date}T00:00:00`);
const dateOf = (time: number) => new Date(time).toISOString().replace('T00:00:00.000Z', '');
const days = (...dates: string[]) => dates.map((date) => ({ time: midnight(date) }));

// March 2026: the 12th is a Thursday, the 14th a Saturday. New York changes its clock on the 8th.
test('a day begins with the close before it', () => {
  const daily = days('2026-03-11', '2026-03-12', '2026-03-13', '2026-03-16');
  const found = ['2026-03-11', '2026-03-12', '2026-03-14', '2026-03-16', '2026-03-20', '2026-03-01'].map((day) =>
    lastBefore(daily, day, '1D', NY),
  );
  expect(found).toEqual([-1, 0, 2, 2, 3, -1]);
  expect(lastBefore([], '2026-03-11', '1D', NY)).toBe(-1);
  // East of UTC, where a day begins before midnight in UTC.
  expect(lastBefore(daily, '2026-03-12', '1D', 'Asia/Tokyo')).toBe(0);
});

test.each(['2026-02-28', '2026-03-01', '2026-03-02', '2026-03-03', '2026-03-06'])(
  'a week that is stamped with any of its days: %s',
  (stamp) => {
    const weekly = days('2026-02-23', stamp, '2026-03-09', '2026-03-16');
    expect(
      ['2026-03-08', '2026-03-09', '2026-03-12', '2026-03-15'].map((day) => lastBefore(weekly, day, '1W', NY)),
    ).toEqual([0, 1, 1, 1]);
  },
);

test('a week does not begin in its middle', () => {
  expect(lastBefore(days('2026-02-23', '2026-03-02', '2026-03-09'), '2026-03-08', '1W', NY)).toBe(0);
});

test('months', () => {
  const monthly = days('2026-02-02', '2026-03-02', '2026-04-01');
  expect(['2026-03-12', '2026-03-31', '2026-04-01'].map((day) => lastBefore(monthly, day, '1M', NY))).toEqual([
    0, 0, 1,
  ]);
});

test.each([
  ['over a weekend with a change of the clock', '2026-03-06T14:30:00', '2026-03-09T13:30:00', '2026-03-07'],
  ['from one day to the next', '2026-03-11T13:30:00', '2026-03-12T13:30:00', '2026-03-12'],
])('one day has one price on 5m, 30m, 1h and 1D: %s', (_name, before, after, day) => {
  const session = (open: string, step: number, count: number, close: number) =>
    Array.from({ length: count }, (_, i) => ({
      time: utc(open) + i * step * MINUTE,
      close: i === count - 1 ? close : close + 1 + i,
    }));
  const found = (
    [
      ['5m', 5, 78],
      ['30m', 30, 13],
      ['1h', 60, 7],
    ] as const
  ).map(([interval, step, count]) => {
    const bars = [...session(before, step, count, 50), ...session(after, step, count, 60)];
    const at = lastBefore(bars, day, interval, NY);
    return [at, bars[at]?.close];
  });
  expect(found).toEqual([
    [77, 50],
    [12, 50],
    [6, 50],
  ]);
  expect(lastBefore(days(before.slice(0, 10), after.slice(0, 10)), day, '1D', NY)).toBe(0);
});

test('the clock of the exchange, not that of the coin', () => {
  const coin = Array.from({ length: 72 }, (_, i) => ({ time: midnight('2026-03-10') + i * HOUR }));
  expect(['UTC', 'Asia/Tokyo', NY].map((timezone) => lastBefore(coin, '2026-03-11', '1h', timezone))).toEqual([
    23, 14, 27,
  ]);
});

test('a day that begins at 01:00', () => {
  const hourly = ['19', '20', '21', '22', '23'].map((hour) => ({ time: utc(`2026-04-23T${hour}:00:00`) }));
  expect(lastBefore(hourly, '2026-04-24', '1h', 'Africa/Cairo')).toBe(2);
});

test('the last bar of a day that is shorter than its interval is over when the next day begins', () => {
  const bars = [0, 5, 10, 15, 20, 24, 29].map((hour) => ({ time: midnight('2026-03-11') + hour * HOUR }));
  expect(['2026-03-11', '2026-03-12', '2026-03-13'].map((day) => lastBefore(bars, day, '5h', 'UTC'))).toEqual([
    -1, 4, 6,
  ]);
  // Nothing says yet that it is over at midnight.
  expect(lastBefore(bars.slice(0, 5), '2026-03-12', '5h', 'UTC')).toBe(3);
});

test('two days are over when the next bar begins', () => {
  const bars = days('2026-03-11', '2026-03-13', '2026-03-17');
  const found = ['2026-03-13', '2026-03-14', '2026-03-16', '2026-03-17', '2026-03-19'].map((day) =>
    lastBefore(bars, day, '2D', NY),
  );
  expect(found).toEqual([0, 0, 0, 1, 2]);
});

test('halving finds what a walk finds', () => {
  const random = numbers(1);
  const steps: [Interval, () => number][] = [
    ['5m', () => 5 * MINUTE * random(1, 40)],
    ['1h', () => HOUR * random(1, 20)],
    ['4h', () => 4 * HOUR * random(1, 12)],
    ['1D', () => DAY * random(1, 5)],
    ['1W', () => 7 * DAY * random(1, 3)],
    ['1M', () => random(1, 3)],
  ];
  for (let run = 0; run < 3000; run++) {
    const [interval, step] = steps[run % steps.length]!;
    const count = random(0, 60);
    // A Monday, up to two years later.
    let at = interval === '1M' ? random(0, 24) : midnight('2025-01-06') + 7 * DAY * random(0, 104);
    const bars = Array.from({ length: count }, () => {
      at += step();
      if (interval === '1M') {
        return { time: Date.UTC(2025, at, random(1, 28)) };
      }
      return { time: interval === '1W' ? at + DAY * random(-2, 4) : at };
    });
    const [first, last] = [bars[0]?.time ?? midnight('2026-03-11'), bars.at(-1)?.time ?? midnight('2026-03-11')];
    const day = new Date(random(first / DAY - 2, last / DAY + 40) * DAY).toISOString().slice(0, 10);
    const start = /[DWM]$/.test(interval) ? midnight(day) : fromZoned(midnight(day), NY);
    const walked = bars.map(({ time }) => endOf(time, interval) <= start).lastIndexOf(true);
    expect(lastBefore(bars, day, interval, NY), `run ${run}: ${interval}, ${day}`).toBe(walked);
  }
});

test.each(['1D', '2D'] as const)('100,000 bars of %s need less than 20 looks', (interval) => {
  let looks = 0;
  const step = interval === '1D' ? 1 : 2;
  const bars = Array.from({ length: 100_000 }, (_, i) => ({
    get time() {
      looks++;
      return midnight('1900-01-01') + i * step * DAY;
    },
  }));
  const before = (midnight('2026-03-12') - midnight('1900-01-01')) / DAY;
  expect(lastBefore(bars, '2026-03-12', interval, NY)).toBe(Math.floor(before / step) - 1);
  expect(looks).toBeLessThan(20);
});

test('where periods end', () => {
  const end = (date: string, interval: Interval) => dateOf(endOf(midnight(date), interval));
  expect(end('2026-03-08', '1W')).toBe('2026-03-16');
  expect(end('2026-03-02', '2W')).toBe('2026-03-16');
  expect(end('2025-12-01', '3M')).toBe('2026-03-01');
  expect(end('2026-01-05', '12M')).toBe('2027-01-01');
  expect(end('2026-03-13', '1D')).toBe('2026-03-14');
});

test('where periods begin', () => {
  const start = (text: string, interval: Interval) => dateOf(startOf(utc(text), interval));
  expect(start('2026-03-04T00:00:00', '2W')).toBe('2026-03-02');
  expect(start('2026-03-31T00:00:00', '3M')).toBe('2026-03-01');
  expect(start('2026-03-14T00:00:00', '1D')).toBe('2026-03-14');
  expect(start('2026-03-14T14:35:00', '5m')).toBe('2026-03-14T14:35:00.000Z');
});

test('before 1970', () => {
  const start = (date: string, interval: Interval) => dateOf(startOf(midnight(date), interval));
  expect([start('1969-12-26', '1W'), start('1969-12-28', '1W'), start('1969-12-31', '1W')]).toEqual([
    '1969-12-22',
    '1969-12-29',
    '1969-12-29',
  ]);
  expect(start('1969-12-31', '1M')).toBe('1969-12-01');
});

test('open', () => {
  const day = { time: midnight('2026-03-13') };
  expect(isOpen(day, '1D', NY, utc('2026-03-14T03:59:00'))).toBe(true);
  expect(isOpen(day, '1D', NY, utc('2026-03-14T04:00:00'))).toBe(false);
  const hour = { time: utc('2026-03-13T19:30:00') };
  expect(isOpen(hour, '1h', NY, utc('2026-03-13T20:29:00'))).toBe(true);
  expect(isOpen(hour, '1h', NY, utc('2026-03-13T20:30:00'))).toBe(false);
  expect(isOpen({ ...hour, closed: true }, '1h', NY, utc('2026-03-13T20:00:00'))).toBe(false);
  expect(isOpen({ ...hour, closed: false }, '1h', NY, utc('2026-03-13T20:00:00'))).toBe(true);
});

test('what is a day', () => {
  for (const day of ['2026-03-12', '2024-02-29', '1900-01-01']) {
    expect(isDay(day), day).toBe(true);
  }
  const others = [
    '2026-02-29',
    '2026-02-30',
    '2026-13-01',
    '2026-3-1',
    '0002-03-12',
    '1899-12-31',
    '',
    '2026-03-12T00:00',
    ' 2026-03-12',
    '+012026-03', // a month of the year 12026
    5,
    null,
  ];
  for (const other of others) {
    expect(isDay(other), String(other)).toBe(false);
  }
});

// 8 March 2026 is a Sunday.
test('a week that begins on Sunday', () => {
  const week = (date: string) => [startOf, endOf].map((of) => dateOf(of(midnight(date), '1W', true)));
  for (const date of ['2026-03-08', '2026-03-09', '2026-03-14']) {
    expect(week(date)).toEqual(['2026-03-08', '2026-03-15']);
  }
  expect(week('2026-03-07')).toEqual(['2026-03-01', '2026-03-08']);
  expect(week('1969-12-28')).toEqual(['1969-12-28', '1970-01-04']);
  expect(dateOf(endOf(midnight('2026-03-08'), '2W', true))).toBe('2026-03-22');
  // Nothing else has another start.
  expect(dateOf(startOf(midnight('2026-03-08'), '1D', true))).toBe('2026-03-08');
  expect(dateOf(endOf(midnight('2026-03-08'), '1M', true))).toBe('2026-04-01');
});

test('percent since the Sunday that a week begins with counts from the week before it', () => {
  const weekly = days('2026-03-01', '2026-03-08', '2026-03-15');
  const since = (fromSunday?: boolean) =>
    ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-15'].map((day) =>
      lastBefore(weekly, day, '1W', NY, fromSunday),
    );
  expect(since(true)).toEqual([-1, 0, 0, 1]);
  // As futures have them: the evening of Sunday belongs to Monday.
  expect(since()).toEqual([-1, -1, 0, 0]);
});
