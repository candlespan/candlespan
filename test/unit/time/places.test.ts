import { describe, expect, test } from 'vitest';
import { toZoned } from '../../../src/scale/time-zone.ts';
import { placesOf } from '../../../src/time/places.ts';
import type { Interval } from '../../../src/types.ts';
import { randomSource } from '../../helpers/markets.ts';

const at = (text: string) => Date.parse(`${text}Z`);
const barsOf = (...texts: string[]) => texts.map((text) => ({ time: at(text) }));
const place = (
  interval: Interval,
  bars: { time: number }[],
  time: string,
  from: Interval = interval,
  timezone = 'UTC',
) => placesOf(bars, interval, timezone).indexOf(at(time), from);

const HOURS = barsOf('2026-12-21T20:00', '2026-12-21T21:00', '2026-12-22T14:00', '2026-12-22T15:00');
const DAYS = barsOf('2026-12-18T00:00', '2026-12-21T00:00', '2026-12-22T00:00');

test('a time in the loaded bars: the last one that is not newer, exact', () => {
  expect(place('1h', HOURS, '2026-12-21T21:00')).toEqual({ index: 1, approximate: false });
  expect(place('1h', HOURS, '2026-12-21T21:35', '5m')).toEqual({ index: 1, approximate: false });
  // In the newest bar.
  expect(place('1h', HOURS, '2026-12-22T15:59', '1m')).toEqual({ index: 3, approximate: false });
});

test('a time that has no bar was a guess, or a holiday has come: the bar before it, and still a guess', () => {
  expect(place('1h', HOURS, '2026-12-22T03:00')).toEqual({ index: 1, approximate: true });
  expect(place('1h', HOURS, '2026-12-21T22:00', '5m')).toEqual({ index: 1, approximate: true });
  expect(place('1D', DAYS, '2026-12-19T00:00')).toEqual({ index: 0, approximate: true });
  // Nobody has traded in the first minutes of an hour that has a bar.
  const minutes = barsOf('2026-12-21T19:50', '2026-12-21T20:07', '2026-12-21T20:08');
  expect(place('1m', minutes, '2026-12-21T20:00', '1h')).toEqual({ index: 0, approximate: false });
});

test('after the last bar: counted, and a guess', () => {
  expect(place('1h', HOURS, '2026-12-22T18:00')).toEqual({ index: 6, approximate: true });
  expect(place('1D', DAYS, '2026-12-25T00:00')).toEqual({ index: 5, approximate: true });
});

test('before the first bar there is none, and no bars have none', () => {
  expect([
    place('1h', HOURS, '2026-12-21T19:59', '1m'),
    place('1h', [], '2026-12-21T20:00'),
    place('1h', HOURS, 'x'),
  ]).toEqual([null, null, null]);
});

test('with the whole history, a period that the first bar lies in has its place there', () => {
  const inWhole = (interval: Interval, bars: { time: number }[], time: string, from: Interval, timezone = 'UTC') =>
    placesOf(bars, interval, timezone, { complete: true }).indexOf(at(time), from);
  // The day of the first hour, its week and its month.
  expect(inWhole('1h', HOURS, '2026-12-21T00:00', '1D')).toEqual({ index: 0, approximate: true });
  expect(inWhole('1D', DAYS, '2026-12-14T00:00', '1W')).toEqual({ index: 0, approximate: false });
  expect(inWhole('1W', DAYS, '2026-12-01T00:00', '1M')).toEqual({ index: 0, approximate: false });
  // The first trade was at 10:07.
  const minutes = barsOf('2026-12-21T10:07', '2026-12-21T10:08');
  expect(inWhole('1m', minutes, '2026-12-21T10:00', '1h')).toEqual({ index: 0, approximate: false });
  // One that ended when the first bar began has none. The day ends at 05:00 UTC in New York.
  expect(inWhole('1m', minutes, '2026-12-21T09:07', '1h')).toBeNull();
  expect(inWhole('1h', HOURS, '2026-12-20T00:00', '1D')).toBeNull();
  const night = barsOf('2026-12-22T04:00', '2026-12-22T05:00');
  expect(inWhole('1h', night, '2026-12-21T00:00', '1D', 'America/New_York')).toEqual({ index: 0, approximate: true });
  expect(inWhole('1h', night.slice(1), '2026-12-21T00:00', '1D', 'America/New_York')).toBeNull();
  expect(inWhole('1D', DAYS, '2026-12-17T20:00', '1h')).toBeNull();
});

test('while older bars can come, a period that the first bar lies in has no place', () => {
  expect(place('1h', HOURS, '2026-12-21T00:00', '1D')).toBeNull();
  expect(place('1D', DAYS, '2026-12-14T00:00', '1W')).toBeNull();
  expect(place('1m', barsOf('2026-12-21T10:07'), '2026-12-21T10:00', '1h')).toBeNull();
});

test('an hour on days: the date at the exchange, a guess', () => {
  expect(place('1D', DAYS, '2026-12-22T02:00', '1h')).toEqual({ index: 2, approximate: true });
  expect(place('1D', DAYS, '2026-12-22T02:00', '1h', 'America/New_York')).toEqual({ index: 1, approximate: true });
});

test('a day on hours: its first bar, and on a closed day the last one before', () => {
  expect(place('1h', HOURS, '2026-12-22T00:00', '1D')).toEqual({ index: 2, approximate: true });
  // The day begins at 05:00 UTC there.
  expect(place('1h', HOURS, '2026-12-22T00:00', '1D', 'America/New_York')).toEqual({ index: 2, approximate: true });
  const overChristmas = barsOf('2026-12-24T14:00', '2026-12-24T15:00', '2026-12-28T14:00');
  expect(place('1h', overChristmas, '2026-12-25T00:00', '1D')).toEqual({ index: 1, approximate: true });
  expect(place('1h', HOURS, '2026-12-20T00:00', '1D')).toBeNull();
  expect(place('1h', HOURS, '2026-12-23T00:00', '1D')).toEqual({ index: 12, approximate: true });
});

test('weeks and months', () => {
  const weeks = barsOf('2026-12-07T00:00', '2026-12-14T00:00', '2026-12-21T00:00');
  // A Sunday of coins belongs to the week that it ends.
  expect(place('1W', weeks, '2026-12-20T00:00', '1D')).toEqual({ index: 1, approximate: false });
  // The same week, stamped with another day.
  expect(place('1W', weeks, '2026-12-15T00:00')).toEqual({ index: 1, approximate: false });
  expect(place('1D', DAYS, '2026-12-21T00:00', '1W')).toEqual({ index: 1, approximate: false });
  const months = barsOf('2026-11-02T00:00', '2026-12-01T00:00');
  expect(place('1M', months, '2026-11-01T00:00')).toEqual({ index: 0, approximate: false });
  expect(place('1M', months, '2027-02-10T00:00', '1D')).toEqual({ index: 3, approximate: true });
});

test('bars of a quarter and of two days: whole ones are counted after the last one', () => {
  const quarters = barsOf('2026-07-01T00:00', '2026-10-01T00:00');
  expect(place('3M', quarters, '2026-12-31T00:00', '1D')).toEqual({ index: 1, approximate: false });
  expect(place('3M', quarters, '2027-02-10T00:00', '1D')).toEqual({ index: 2, approximate: true });
  expect(placesOf(quarters, '3M', 'UTC').timeOf(3)).toBe(at('2027-04-01T00:00'));
  // Friday and Monday are one bar here, and only the exchange knows that.
  const pairs = barsOf('2026-12-16T00:00', '2026-12-18T00:00', '2026-12-22T00:00');
  expect(place('2D', pairs, '2026-12-21T00:00', '1D')).toEqual({ index: 1, approximate: false });
  expect(place('2D', pairs, '2026-12-24T00:00', '1D')).toEqual({ index: 3, approximate: true });
  expect(placesOf(pairs, '2D', 'UTC').timeOf(3)).toBe(at('2026-12-24T00:00'));
});

test('from a place to its time and back', () => {
  for (const [interval, bars] of [
    ['1h', HOURS],
    ['1D', DAYS],
    ['1M', barsOf('2026-11-01T00:00', '2026-12-01T00:00')],
  ] as const) {
    const places = placesOf(bars, interval, 'UTC');
    for (let index = 0; index < 40; index++) {
      expect(places.indexOf(places.timeOf(index)!, interval)?.index).toBe(index);
    }
    expect(places.timeOf(-1)).toBeNull();
  }
  expect(placesOf([], '1h', 'UTC').timeOf(0)).toBeNull();
});

describe('after the last bar, with a week or more loaded', () => {
  const DAY = 86_400_000;
  /** Shares: Monday to Friday, seven bars a day from 14:30 UTC, in winter 9:30 in New York. */
  const shares = (from: string, to: string, closed: string[] = []) => {
    const bars: { time: number }[] = [];
    for (let day = at(`${from}T00:00`); day <= at(`${to}T00:00`); day += DAY) {
      const date = new Date(day);
      if (date.getUTCDay() % 6 === 0 || closed.includes(date.toISOString().slice(0, 10))) {
        continue;
      }
      for (let hour = 0; hour < 7; hour++) {
        bars.push({ time: day + 14.5 * 3_600_000 + hour * 3_600_000 });
      }
    }
    return bars;
  };
  const text = (time: number | null) => new Date(time!).toISOString().slice(0, 16);

  test('hours go on over the night and the weekend, as the weeks before did', () => {
    const bars = shares('2026-11-30', '2026-12-18');
    const places = placesOf(bars, '1h', 'America/New_York');
    const after = (later: number) => text(places.timeOf(bars.length - 1 + later));
    expect([after(1), after(7), after(8), after(35), after(36)]).toEqual([
      '2026-12-21T14:30',
      '2026-12-21T20:30',
      '2026-12-22T14:30',
      '2026-12-25T20:30',
      '2026-12-28T14:30',
    ]);
    for (let index = 0; index < bars.length + 80; index++) {
      expect(places.indexOf(places.timeOf(index)!, '1h')).toEqual({ index, approximate: index >= bars.length });
    }
    // On a day of the next week, and on a Saturday, where the last bar before it counts.
    expect(places.indexOf(at('2026-12-22T00:00'), '1D')).toEqual({ index: bars.length + 7, approximate: true });
    expect(places.indexOf(at('2026-12-26T00:00'), '1D')).toEqual({ index: bars.length + 34, approximate: true });
    expect(places.indexOf(at('2026-12-19T12:00'), '1h')).toEqual({ index: bars.length - 1, approximate: true });
  });

  test('the clocks change at the exchange, and its hours stay', () => {
    const bars = shares('2027-02-15', '2027-03-12');
    expect(text(placesOf(bars, '1h', 'America/New_York').timeOf(bars.length))).toBe('2027-03-15T13:30');
  });

  test.each([
    // On 14 March 2027 it is 3:00 in New York after 1:59, and on 7 November 2027 1:00 comes twice.
    ['America/New_York', '30m', '2027-02-10T00:00', '2027-03-12T20:00'],
    ['America/New_York', '30m', '2027-10-01T00:00', '2027-11-05T20:00'],
    ['Europe/Warsaw', '1h', '2027-02-20T00:00', '2027-03-26T20:00'],
    // At midnight.
    ['America/Santiago', '1h', '2027-08-01T00:00', '2027-09-03T20:00'],
  ] as const)(
    'around the clock in %s, %s bars: each place has a later time of its own when the clocks change, and it leads back',
    (zone, interval, from, to) => {
      const step = interval === '1h' ? 3_600_000 : 1_800_000;
      const bars = Array.from({ length: (at(to) - at(from)) / step }, (_, i) => ({ time: at(from) + i * step }));
      const places = placesOf(bars, interval, zone);
      let last = bars.at(-1)!.time;
      // Over the change and a year on, to the next one.
      for (let index = bars.length; index < bars.length + (400 * DAY) / step; index++) {
        const time = places.timeOf(index)!;
        if (time <= last) {
          throw new Error(`${text(time)} after ${text(last)}`);
        }
        const found = places.indexOf(time, interval)!.index;
        if (found !== index) {
          throw new Error(`${text(time)} is at ${found} and not at ${index}`);
        }
        last = time;
      }
      expect(last).toBeGreaterThan(bars.at(-1)!.time + 399 * DAY);
    },
  );

  test('days leave the weekend out, and a holiday in one week closes no day', () => {
    const days = shares('2026-11-20', '2026-12-18', ['2026-11-26', '2026-12-11'])
      .filter((_, i) => i % 7 === 0)
      .map(({ time }) => ({ time: Math.floor(time / DAY) * DAY }));
    const places = placesOf(days, '1D', 'America/New_York');
    const next = Array.from({ length: 6 }, (_, i) => text(places.timeOf(days.length + i)).slice(8, 10));
    expect(next).toEqual(['21', '22', '23', '24', '25', '28']);
  });

  test('one session on a Saturday opens no Saturday to come', () => {
    const bars = [...shares('2026-11-20', '2026-12-18'), { time: at('2026-12-05T14:30') }].sort(
      (a, b) => a.time - b.time,
    );
    const places = placesOf(bars, '1h', 'America/New_York');
    expect(text(places.timeOf(bars.length + 35))).toBe('2026-12-28T14:30');
  });

  test('a market that never closes, and older bars that come later', () => {
    const start = at('2026-12-01T00:00');
    const all = Array.from({ length: 24 * 20 }, (_, i) => ({ time: start + i * 3_600_000 }));
    const short = all.slice(-48);
    expect(placesOf(short, '1h', 'UTC').timeOf(48)).toBe(start + all.length * 3_600_000);
    expect(placesOf(all, '1h', 'UTC').timeOf(all.length + 100)).toBe(start + (all.length + 100) * 3_600_000);
    const bars = shares('2026-11-30', '2026-12-18');
    const few = bars.slice(-14);
    expect(text(placesOf(few, '1h', 'America/New_York').timeOf(14))).toBe('2026-12-18T21:30');
    expect(text(placesOf(bars, '1h', 'America/New_York').timeOf(bars.length))).toBe('2026-12-21T14:30');
  });
});

test('weeks that begin on Sunday have their Sunday in them, and all others are as before', () => {
  const weeks = barsOf('2026-12-06T00:00', '2026-12-13T00:00', '2026-12-20T00:00');
  const sunday = at('2026-12-13T00:00');
  const on = (interval: Interval, bars: { time: number }[], from: Interval, fromSunday = false) =>
    placesOf(bars, interval, 'UTC', { fromSunday }).indexOf(sunday, from);
  expect(on('1W', weeks, '1D', true)).toEqual({ index: 1, approximate: false });
  expect(on('1W', weeks, '1D')).toEqual({ index: 0, approximate: false });
  // A point of that week on days, where Friday and Saturday are closed.
  const days = barsOf('2026-12-10T00:00', '2026-12-13T00:00', '2026-12-14T00:00', '2026-12-15T00:00');
  expect(on('1D', days, '1W', true)).toEqual({ index: 1, approximate: false });
  expect(on('1D', days, '1W')).toEqual({ index: 2, approximate: false });
  // The days after the week of the last bar are in the next one.
  const next = (day: string) =>
    placesOf(weeks, '1W', 'UTC', { complete: true, fromSunday: true }).indexOf(at(`${day}T00:00`), '1D');
  expect([next('2026-12-26'), next('2026-12-27')]).toEqual([
    { index: 2, approximate: false },
    { index: 3, approximate: true },
  ]);
  // The week before the first one had ended when that began, also with the whole history.
  const whole = placesOf(weeks, '1W', 'UTC', { complete: true, fromSunday: true });
  expect(whole.indexOf(at('2026-11-29T00:00'), '1W')).toBeNull();
});

describe('in the weeks after a change of the clocks the next week is as the market has it', () => {
  const [HOUR, DAY] = [3_600_000, 86_400_000];
  const isWeekday = (local: number) => new Date(local).getUTCDay() % 6 !== 0;
  const hourOf = (local: number) => (local % DAY) / HOUR;
  /** Whether a bar begins at a moment, and at that time on the clock of the exchange. */
  const markets: Readonly<Record<string, [Interval, (time: number, local: number) => boolean]>> = {
    'around the clock, four hours of UTC': ['4h', (time) => time % (4 * HOUR) === 0],
    'around the clock, two hours of UTC': ['2h', (time) => time % (2 * HOUR) === 0],
    'closed at the weekend of UTC, four hours of UTC': ['4h', (time) => time % (4 * HOUR) === 0 && isWeekday(time)],
    'around the clock, hours': ['1h', (time) => time % HOUR === 0],
    'around the clock, four hours of the exchange': ['4h', (_, local) => local % (4 * HOUR) === 0],
    'shares, from 9:30 to 16:00': [
      '1h',
      (_, local) => isWeekday(local) && hourOf(local) % 1 === 0.5 && hourOf(local) > 9 && hourOf(local) < 16,
    ],
    'futures, from 18:00 to 17:00 of the next day': [
      '1h',
      (_, local) => local % HOUR === 0 && isWeekday(local + 6 * HOUR) && hourOf(local) !== 17,
    ],
    'futures, four hours from 18:00 on': [
      '4h',
      (_, local) => isWeekday(local + 6 * HOUR) && (local + 6 * HOUR) % (4 * HOUR) === 0,
    ],
  };
  const changes = [
    ['America/New_York', '2026-11-01T06:00'],
    ['America/New_York', '2027-03-14T07:00'],
    ['Europe/London', '2026-10-25T01:00'],
    ['Europe/London', '2027-03-28T01:00'],
    ['Australia/Sydney', '2026-10-03T16:00'],
    ['Australia/Sydney', '2027-04-03T16:00'],
  ] as const;
  /** Days after the change on which the market was closed. */
  const holidays = { 'no holiday': [0, 0], 'a holiday': [3, 4], 'closed for the whole new week': [0, 7] } as const;

  test.each(Object.keys(markets))('%s', (name) => {
    const [interval, begins] = markets[name]!;
    const wrong: string[] = [];
    for (const [zone, change] of changes) {
      const all: number[] = [];
      for (let time = at(change) - 40 * DAY; time < at(change) + 45 * DAY; time += HOUR / 2) {
        if (begins(time, toZoned(time, zone))) {
          all.push(time);
        }
      }
      for (const [holiday, [from, to]] of Object.entries(holidays)) {
        for (let hours = 5; hours < 34 * 24; hours += 13) {
          const now = at(change) + hours * HOUR;
          const isClosed = (time: number) => time >= at(change) + from * DAY && time < at(change) + to * DAY;
          const bars = all.filter((time) => time <= now && !isClosed(time)).map((time) => ({ time }));
          const last = bars.at(-1)!.time;
          // Before the first bar of the new time nobody can know which of both clocks the market follows.
          if (last < at(change)) {
            continue;
          }
          const next = all.filter((time) => time > last && time <= last + 7 * DAY);
          if (next.some(isClosed)) {
            continue;
          }
          const places = placesOf(bars, interval, zone);
          const isRight = next.every(
            (time, i) =>
              places.timeOf(bars.length + i) === time && places.indexOf(time, interval)!.index === bars.length + i,
          );
          if (!isRight) {
            wrong.push(`${zone} ${change}, ${holiday}, ${Math.floor(hours / 24)} days later`);
          }
        }
      }
    }
    expect([...new Set(wrong)]).toEqual([]);
  });

  test.each([
    ['5m', 0.1],
    ['5m', 0.3],
    ['5m', 0.7],
    ['1h', 0.4],
    ['1h', 0.9],
  ] as const)(
    'shares whose %s bars are there with a chance of %d keep the hours of the exchange',
    (interval, chance) => {
      for (const [zone, change] of changes) {
        for (let seed = 1; seed <= 10; seed++) {
          const random = randomSource(seed);
          const isOpen = (local: number) => isWeekday(local) && hourOf(local) >= 9.5 && hourOf(local) < 16;
          const all: { time: number }[] = [];
          // With a short history a few missing bars are a large part of the times of a day.
          for (let time = at(change) - (seed % 2 ? 30 : 10) * DAY; time < at(change) + 10 * DAY; time += 5 * 60_000) {
            const local = toZoned(time, zone);
            if (isOpen(local) && (interval === '5m' || hourOf(local) % 1 === 0.5) && random() < chance) {
              all.push({ time });
            }
          }
          for (let hours = 32; hours < 240; hours += 9) {
            const bars = all.filter(({ time }) => time <= at(change) + hours * HOUR);
            const places = placesOf(bars, interval, zone);
            for (let later = 0; later < 40; later++) {
              expect(isOpen(toZoned(places.timeOf(bars.length + later)!, zone))).toBe(true);
            }
          }
        }
      }
    },
  );

  test('one week of shares is enough, also when it is an hour shorter in UTC', () => {
    const [begins, zone] = [markets['shares, from 9:30 to 16:00']![1], 'America/New_York'];
    const from = at('2027-03-08T14:30');
    const all = Array.from({ length: 30 * 24 }, (_, i) => ({ time: from + i * HOUR })).filter(({ time }) =>
      begins(time, toZoned(time, zone)),
    );
    // Until Monday at 9:30.
    const bars = all.filter(({ time }) => time <= at('2027-03-15T13:30'));
    const places = placesOf(bars, '1h', zone);
    expect(all.slice(bars.length, bars.length + 40).map((_, i) => ({ time: places.timeOf(bars.length + i) }))).toEqual(
      all.slice(bars.length, bars.length + 40),
    );
  });
});
