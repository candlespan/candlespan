import { describe, expect, test } from 'vitest';
import { placeIn, type Market } from '../../../src/events/periods.ts';
import { sessionsIn } from '../../../src/time/sessions.ts';
import { readDate } from '../../../src/time/hours.ts';
import type { Interval } from '../../../src/types.ts';

const NEW_YORK: Market = { timezone: 'America/New_York' };
const SHARES: Market = {
  ...NEW_YORK,
  hours: {
    week: {
      mon: ['09:30-16:00'],
      tue: ['09:30-16:00'],
      wed: ['09:30-16:00'],
      thu: ['09:30-16:00'],
      fri: ['09:30-16:00'],
    },
  },
};
/** From Sunday 18:00 on, which is Monday. */
const FUTURES: Market = { ...NEW_YORK, hours: { week: { mon: ['18:00-17:00'], tue: ['18:00-17:00'] } } };

/** Which bar has it: `2` in its period, `>2` after a gap, `2 first` where older ones of its day can be missing. */
function placer(interval: Interval, times: readonly string[], market: Market = NEW_YORK, complete = false) {
  const bars = times.map((time) => ({ time: Date.parse(time) }));
  const place = placeIn({ bars, interval, complete }, market, sessionsIn(market));
  return (when: string) => {
    const day = readDate(when);
    const found = place(day === null ? { time: Date.parse(when), isDay: false } : { time: day, isDay: true });
    if (typeof found === 'string') {
      return found;
    }
    return { period: `${found.index}`, gap: `>${found.index}`, first: `${found.index} first` }[found.by];
  };
}

test('a bar of five minutes has its first millisecond and not that of the next one', () => {
  const at = placer('5m', ['2026-03-06T15:00Z', '2026-03-06T15:05Z', '2026-03-06T15:10Z']);
  expect(at('2026-03-06T15:04:59.999Z')).toBe('0');
  expect(at('2026-03-06T15:05Z')).toBe('1');
  expect(at('2026-03-06T14:59:59.999Z')).toBe('older');
  expect(at('2026-03-06T15:14:59.999Z')).toBe('2');
  expect(at('2026-03-06T15:15Z')).toBe('later');
});

test('a bar of an hour ends with the session, and with the next bar', () => {
  const at = placer('1h', ['2026-03-06T19:30Z', '2026-03-06T20:30Z', '2026-03-09T13:30Z'], SHARES);
  expect(at('2026-03-06T20:59Z')).toBe('1');
  expect(at('2026-03-06T21:00Z')).toBe('>2');
  // Nobody has told the hours: then an hour is an hour.
  expect(placer('1h', ['2026-03-06T20:30Z'])('2026-03-06T21:00Z')).toBe('0');
  expect(placer('1h', ['2026-03-06T15:00Z', '2026-03-06T15:30Z'])('2026-03-06T15:45Z')).toBe('1');
});

test('what comes while nobody trades stands at the next bar, and says so', () => {
  const daily = placer('1D', ['2026-03-06', '2026-03-09', '2026-03-10']);
  expect(daily('2026-03-07T15:00Z')).toBe('>1');
  expect(daily('2026-03-07')).toBe('>1');
  // Before the open, and still on the day of the bar.
  expect(daily('2026-03-09T12:00Z')).toBe('1');
  const hourly = placer('1h', ['2026-03-06T20:30Z', '2026-03-09T13:30Z'], SHARES);
  expect(hourly('2026-03-07T15:00Z')).toBe('>1');
  expect(hourly('2026-03-09T12:00Z')).toBe('>1');
  // Without a bar before it nobody can say that there is none.
  expect(placer('1D', ['2026-03-09'])('2026-03-07')).toBe('older');
});

test('the clocks of New York change on 8 March 2026, and the bars at 09:30 have what happens then', () => {
  const opens = ['2026-03-06T14:30Z', '2026-03-09T13:30Z'];
  const at = placer('5m', opens, SHARES);
  expect(opens.map(at)).toEqual(['0', '1']);
  expect(at('2026-03-09T13:29:59Z')).toBe('>1');
  const daily = placer('1D', ['2026-03-06', '2026-03-09'], SHARES);
  expect(opens.map(daily)).toEqual(['0', '1']);
  // 23:30 in New York, and the next day in UTC.
  expect(daily('2026-03-07T04:30Z')).toBe('0');
  expect(daily('2026-03-10T03:30Z')).toBe('1');
});

test('a Sunday evening belongs to Monday where the sessions say so', () => {
  const sunday = '2026-03-08T22:00Z'; // 18:00 in New York
  expect(placer('1D', ['2026-03-06', '2026-03-09'], FUTURES)(sunday)).toBe('1');
  expect(placer('1D', ['2026-03-06', '2026-03-09', '2026-03-10'], FUTURES)('2026-03-09T21:30Z')).toBe('1');
  expect(placer('1D', ['2026-03-06', '2026-03-09'])(sunday)).toBe('>1');
  // The first bar of that trading day, on a chart of hours.
  expect(placer('1h', ['2026-03-06T21:00Z', '2026-03-08T22:00Z', '2026-03-08T23:00Z'], FUTURES)('2026-03-09')).toBe(
    '1',
  );
});

describe('a day', () => {
  const bars = ['2026-03-05T14:30Z', '2026-03-05T14:35Z', '2026-03-06T14:30Z', '2026-03-09T13:30Z'];
  test('on a chart of minutes it is the first bar of that day', () => {
    const at = placer('5m', bars, SHARES);
    expect(at('2026-03-06')).toBe('2');
    expect(at('2026-03-07')).toBe('>3');
    expect(at('2026-03-10')).toBe('later');
    expect(at('2026-03-04')).toBe('older');
  });
  test('history can begin in the middle of it', () => {
    expect(placer('5m', bars, SHARES)('2026-03-05')).toBe('0 first');
    expect(placer('5m', bars, SHARES, true)('2026-03-05')).toBe('0');
  });
});

test('a week and a month have all of their days', () => {
  const weekly = placer('1W', ['2026-03-02', '2026-03-09']);
  expect(weekly('2026-03-04T18:00Z')).toBe('0');
  expect(weekly('2026-03-07')).toBe('0');
  expect(weekly('2026-03-16')).toBe('later');
  // Stamped with a Friday, and still the week of that Monday.
  expect(placer('1W', ['2026-03-06', '2026-03-13'])('2026-03-03')).toBe('0');
  const monthly = placer('1M', ['2028-01-01', '2028-02-01', '2028-03-01']);
  expect(monthly('2028-02-29')).toBe('1');
  expect(monthly('2028-03-31')).toBe('2');
  expect(monthly('2028-04-01')).toBe('later');
  expect(monthly('2027-12-31')).toBe('older');
});

test('several days in one bar go on until the next one, over any holiday', () => {
  const at = placer('3D', ['2026-03-05', '2026-03-10', '2026-03-13']);
  expect(at('2026-03-09')).toBe('0');
  expect(at('2026-03-13')).toBe('2');
  expect(at('2026-03-16')).toBe('later');
});

test('hours with a break, and hours that nobody can read', () => {
  const tokyo: Market = { timezone: 'Asia/Tokyo', hours: { week: { mon: ['09:00-11:30', '12:30-15:00'] } } };
  const at = placer('1h', ['2026-03-09T00:00Z', '2026-03-09T01:00Z', '2026-03-09T02:00Z', '2026-03-09T03:30Z'], tokyo);
  expect(at('2026-03-09T02:29Z')).toBe('2');
  expect(at('2026-03-09T02:45Z')).toBe('>3');
  expect(sessionsIn({ timezone: 'UTC', hours: { week: {} } })).toBeNull();
  expect(sessionsIn({ timezone: 'UTC', hours: '24/7' })?.on(0)).toHaveLength(1);
});
