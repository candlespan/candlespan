import { describe, expect, it, vi } from 'vitest';
import { formatBar, formatTime, timeTicks } from '../../../src/scale/time-labels.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const NY = 'America/New_York';
const utc = Date.UTC;
const barsAt = (times: number[]): Bar[] => times.map((time) => bar(time));
const series = (start: number, step: number, count: number) =>
  barsAt(Array.from({ length: count }, (_, i) => start + i * step));
const ticks = (bars: Bar[], interval: Interval, barWidth = 100, timezone = NY, from = 0) =>
  timeTicks(bars, from, bars.length - 1, barWidth, interval, timezone, 'en-GB');
const labels = (...args: Parameters<typeof ticks>) => ticks(...args).map((t) => t.label);

describe('time labels', () => {
  it('keeps the date of daily bars in any timezone', () => {
    expect(formatTime(utc(2026, 10, 21), '1D', NY, 'en-GB')).toBe('21 Nov 2026');
    expect(formatTime(utc(2026, 10, 20, 19, 30), '1h', NY, 'en-GB')).toBe('20 Nov 2026, 14:30');
    expect(formatTime(utc(2026, 10, 20, 19, 30, 5), '5s', NY, 'en-GB')).toBe('20 Nov 2026, 14:30:05');
    expect(labels(series(utc(2026, 10, 21), 86_400_000, 2), '1D')).toEqual(['21', '22']);
  });

  it('labels the first bar of a year with the year', () => {
    const days = [28, 29, 30, 31].map((d) => utc(2026, 11, d));
    days.push(...[4, 5, 6, 7, 8].map((d) => utc(2027, 0, d)));
    expect(labels(barsAt(days), '1D')).toEqual(['28', '29', '30', '31', '2027', '5', '6', '7', '8']);
  });

  it('labels the first bar of a month with the month', () => {
    expect(labels(barsAt([utc(2026, 9, 30), utc(2026, 10, 2)]), '1D')).toEqual(['30', 'Nov']);
  });

  it('labels monthly bars with the month, also the first one', () => {
    const months = barsAt([9, 10, 11, 12].map((month) => utc(2026, month, 1)));
    expect(labels(months, '1M')).toEqual(['Oct', 'Nov', 'Dec', '2027']);
  });

  it('labels bars of seconds with seconds, and a full minute without them', () => {
    const bars = series(utc(2026, 10, 20, 19, 29, 50), 5000, 5);
    expect(labels(bars, '5s')).toEqual(['14:29:50', '14:29:55', '14:30', '14:30:05', '14:30:10']);
    // Zoomed out, the full minute goes first.
    expect(labels(bars, '5s', 30)).toEqual(['14:30']);
  });

  it('labels a new local day with the day number', () => {
    // 22:00 New York on 2026-11-20 is 03:00 UTC on 11-21
    expect(labels(series(utc(2026, 10, 21, 3), 3_600_000, 4), '1h')).toEqual(['22:00', '23:00', '21', '01:00']);
  });

  it('writes 24-hour times in every locale', () => {
    const bars = series(utc(2026, 10, 20, 19), 3_600_000, 1);
    for (const locale of ['en-US', 'da-DK', 'ar-EG']) {
      expect(timeTicks(bars, 0, 0, 100, '1h', NY, locale)[0]!.label).toBe('14:00');
    }
  });

  it('counts the years as the bars do, also where the calendar of the country is another one', () => {
    const bars = barsAt([utc(2025, 11, 31), utc(2026, 0, 1)]);
    expect(timeTicks(bars, 0, 1, 100, '1D', 'UTC', 'th-TH').map(({ label }) => label)).toEqual(['31', '2026']);
    expect(formatTime(bars[1]!.time, '1D', 'UTC', 'th-TH')).toContain('2026');
  });

  it('uses the bar before the visible range', () => {
    const bars = barsAt([utc(2026, 11, 31), utc(2027, 0, 4), utc(2027, 0, 5)]);
    expect(ticks(bars, '1D', 100, NY, 1)).toEqual([
      { index: 1, label: '2027' },
      { index: 2, label: '5' },
    ]);
    expect(labels(bars, '1D', 100, NY, 2)).toEqual(['5']);
  });

  it('has the year at the first bar of all if bars of months begin with a January', () => {
    const months = (first: number) => barsAt([0, 3, 6, 9, 12].map((i) => utc(2005, first + i, 1)));
    expect(labels(months(0), '3M', 100)).toEqual(['2005', 'Apr', 'Jul', 'Oct', '2006']);
    expect(labels(months(3), '3M', 100)).toEqual(['Apr', 'Jul', 'Oct', '2006', 'Apr']);
  });

  it('places the heavier label first', () => {
    const days = [29, 30, 31].map((d) => utc(2026, 11, d));
    days.push(utc(2027, 0, 4));
    expect(ticks(barsAt(days), '1D', 40).map((t) => t.index)).toEqual([0, 3]);
  });

  it('prefers a Monday and a 12 hour boundary over lighter neighbors', () => {
    const days = barsAt([7, 8, 9, 12].map((d) => utc(2026, 0, d))); // Wednesday to Monday
    expect(ticks(days, '1D', 40).map((t) => t.index)).toEqual([0, 3]);
    // 10:00, 11:00 and 12:00 in New York
    expect(labels(series(utc(2026, 0, 7, 15), 3_600_000, 3), '1h', 40)).toEqual(['10:00', '12:00']);
  });

  it.each([0.5, 8, 100])('keeps labels apart at bar width %s', (barWidth) => {
    const result = ticks(series(utc(2026, 10, 20), 60_000, 5000), '1m', barWidth);
    expect(result.length).toBeGreaterThan(1);
    for (let i = 1; i < result.length; i++) {
      expect((result[i]!.index - result[i - 1]!.index) * barWidth).toBeGreaterThanOrEqual(80);
    }
  });
});

describe('a label that follows another one', () => {
  const HOUR = 3_600_000;
  const days = Array.from({ length: 1500 }, (_, i) => utc(2021, 0, 1) + i * 24 * HOUR).filter(
    (t) => new Date(t).getUTCDay() % 6 !== 0,
  );
  const hours = (from: number, count: number) =>
    barsAt(days.slice(-250).flatMap((day) => Array.from({ length: count }, (_, i) => day + (from + i) * HOUR)));
  // From 09:30 to 15:30 in New York, summer time.
  const session = hours(13.5, 7);
  const kinds = { year: [/^[A-Z]/, 4], month: [/^\d{1,2}$/, 7], day: [/:/, 10] } as const;

  /** Those that seem to belong to the year, the month or the day of the label before them, and do not. */
  function misleading(bars: Bar[], interval: Interval, barWidth: number, timezone: string): string[] {
    const offset = timezone === 'UTC' ? 0 : 4 * HOUR;
    const all = timeTicks(bars, 0, bars.length - 1, barWidth, interval, timezone, 'en-GB');
    expect(all.length).toBeGreaterThan(10);
    return Object.entries(kinds).flatMap(([unit, [label, digits]]) => {
      const unitOf = (tick: { index: number }) =>
        new Date(bars[tick.index]!.time - offset).toISOString().slice(0, digits);
      return all
        .filter((tick, i) => i > 0 && label.test(tick.label) && unitOf(tick) !== unitOf(all[i - 1]!))
        .map((tick) => `"${tick.label}" is in the ${unit} ${unitOf(tick)}`);
    });
  }

  it.each<[string, Bar[], Interval, string, number[]]>([
    ['daily bars', barsAt(days), '1D', 'UTC', [1.5, 2.5, 3, 4, 8]],
    ['weekly bars', series(utc(2007, 0, 1), 7 * 24 * HOUR, 900), '1W', 'UTC', [2, 4, 8]],
    ['hourly bars round the clock', hours(0, 24), '1h', 'UTC', [1, 1.5, 2.5, 3, 4, 8]],
    ['hourly bars of a stock', session, '1h', NY, [1, 2.5, 4, 8, 10, 12]],
  ])('never seems to belong to another year, month or day: %s', (_, bars, interval, timezone, widths) => {
    for (const width of widths) {
      expect([width, misleading(bars, interval, width, timezone)]).toEqual([width, []]);
    }
  });

  it('says the day where the first bar of the day has no room', () => {
    // Seven bars of 8 pixels are too few for a label on each day. There was a 12:30 of the 25th after the 24th.
    const days = [15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 29].map((day) => utc(2026, 5, day));
    const bars = barsAt(days.flatMap((day) => Array.from({ length: 7 }, (_, i) => day + (13.5 + i) * HOUR)));
    expect(labels(bars, '1h', 8)).toEqual(['16', '18', '22', '24', '25', '29']);
  });

  const quarters = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i * 900_000);
  // A US stock from 09:30 to 16:00, on the screen of a trader in Tokyo: Monday has only its last half hour there.
  const tokyo = days.slice(-15).flatMap((day) => Array.from({ length: 78 }, (_, i) => day + 14.5 * HOUR + i * 300_000));
  // From Monday to Thursday of the second week trading ends early.
  const thin = days.slice(-15).flatMap((day, i) => quarters(day + 14.5 * HOUR, i > 4 && i < 9 ? 9 : 26));
  // Currencies: after New Year the market opens at 22:00, and then come full days.
  const forex = [...quarters(utc(2025, 11, 30), 184), ...quarters(utc(2026, 0, 1, 22), 96)];

  it.each<[string, number[], Interval, string, string[]]>([
    ['a US stock in Tokyo', tokyo, '5m', 'Asia/Tokyo', ['27', '28', '02:00', '03:00', '04:00', '05:00', '29', '01:00']],
    ['a US stock that was hardly traded', thin, '15m', NY, ['27', '29', '31', '12:00', 'Feb']],
    [
      'currencies after New Year',
      forex,
      '15m',
      'UTC',
      ['2026', '2', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00'],
    ],
  ])(
    'a full day after one of a few bars has its labels, in every view: %s',
    (_, times, interval, timezone, expected) => {
      const bars = barsAt(times);
      const all = timeTicks(bars, 0, bars.length - 1, 8, interval, timezone, 'en-GB');
      const texts = all.map(({ label }) => label);
      expect(texts.slice(texts.indexOf(expected[0]!)).slice(0, expected.length)).toEqual(expected);
      // No room for one more label anywhere.
      for (let i = 1; i < all.length; i++) {
        expect((all[i]!.index - all[i - 1]!.index) * 8).toBeLessThan(160);
      }
      for (let from = 0; from + 112 < bars.length; from++) {
        const inView = all.filter(({ index }) => index >= from && index <= from + 112);
        expect(timeTicks(bars, from, from + 112, 8, interval, timezone, 'en-GB')).toEqual(inView);
      }
    },
  );
});

describe('time labels while panning', () => {
  const DAY = 86_400_000;
  const weekdays = Array.from({ length: 700 }, (_, i) => utc(2025, 0, 6) + i * DAY).filter(
    (t) => new Date(t).getUTCDay() % 6 !== 0,
  );
  const daily = barsAt(weekdays);
  const minutes = series(utc(2026, 10, 20, 9, 7), 60_000, 6000);
  // 09:30 to 15:30 in New York, winter time
  const hourly = barsAt(
    weekdays.flatMap((day) => Array.from({ length: 7 }, (_, i) => day + 14.5 * 3_600_000 + i * 3_600_000)),
  );

  it.each([
    [8, /:(00|15|30|45)$/],
    [20, /:[0-5][05]$/],
  ])('labels round minutes at bar width %i', (barWidth, round) => {
    for (let from = 2000; from <= 2060; from++) {
      const result = timeTicks(minutes, from, from + 100, barWidth, '1m', NY, 'en-GB');
      expect(result.length).toBeGreaterThan(4);
      for (const { label } of result) {
        expect(label).toMatch(round);
      }
    }
  });

  const monthly = barsAt(Array.from({ length: 600 }, (_, i) => utc(1977, i, 1)));

  // Every third bar starts a larger unit than the one before, from 5 minutes to a year. Each of them takes the label
  // from its neighbor, so which ones have a label is decided by the last one.
  const rising = [
    ...['17 13:05', '17 13:15', '17 13:30', '17 14:00', '17 15:00', '17 18:00', '18 00:00', '23 00:00'].map(
      (t) => `Nov ${t}`,
    ),
    'Dec 1 00:00',
    'Jan 1 2027 00:00',
  ].map((t) => Date.parse(`${t.includes('2027') ? t : t.replace(/(\w+ \d+)/, '$1 2026')} GMT-0500`));
  const thin = [
    ...series(rising[0]! - 200 * 60_000, 60_000, 200),
    ...rising.flatMap((time) => series(time, 60_000, 3)),
    ...series(rising.at(-1)! + 3 * 60_000, 60_000, 100),
  ];

  // Equal to the placement over all bars, so a label never changes or disappears while its bar is in view.
  it.each<[string, Bar[], Interval, number]>([
    ['1m', minutes, '1m', 8],
    ['1m zoomed out', minutes, '1m', 0.5],
    ['1m, thinly traded', thin, '1m', 20],
    ['1D', daily, '1D', 30],
    ['1D zoomed out', daily, '1D', 0.5],
    ['1M', monthly, '1M', 20],
    ['1M zoomed out', monthly, '1M', 5],
    ['1h from 09:30', hourly, '1h', 30],
    ['1h from 09:30 zoomed out', hourly, '1h', 8],
    ['1h from 09:30 far out', hourly, '1h', 0.5],
  ])('does not depend on the visible range: %s', (_, bars, interval, barWidth) => {
    const all = timeTicks(bars, 0, bars.length - 1, barWidth, interval, NY, 'en-GB');
    const size = Math.min(Math.ceil(800 / barWidth), bars.length - 100);
    const start = Math.floor((bars.length - size) / 2);
    for (let from = start; from <= start + 60; from++) {
      const to = from + size;
      expect(timeTicks(bars, from, to, barWidth, interval, NY, 'en-GB')).toEqual(
        all.filter((t) => t.index >= from && t.index <= to),
      );
    }
    for (let i = 1; i < all.length; i++) {
      expect((all[i]!.index - all[i - 1]!.index) * barWidth).toBeGreaterThanOrEqual(80);
    }
  });
});

it.each([6.5, 5, 3, 2, 1, 0.5])('keeps the years when older bars come, %s pixels a month', (barWidth) => {
  // 7 months: the first page of the history begins in an odd year, and the older one in an even year.
  const all = barsAt(Array.from({ length: 607 }, (_, i) => utc(1976, 5 + i, 1)));
  const yearsFrom = (first: number, from: number) =>
    timeTicks(all.slice(first), from - first, 606 - first, barWidth, '1M', NY, 'en-GB').map(({ label }) => label);
  const shown = yearsFrom(200, 300);
  expect(shown.length).toBeGreaterThan(0);
  expect(yearsFrom(0, 300)).toEqual(shown);
  expect(yearsFrom(187, 300)).toEqual(shown);
  const steps = shown.slice(1).map((year, i) => Number(year) - Number(shown[i]));
  expect(new Set(steps).size).toBeLessThanOrEqual(1);
});

it.each([3, 2, 1.5, 1])('keeps the years when older bars of a year come, %s pixels a year', (barWidth) => {
  const all = barsAt(Array.from({ length: 256 }, (_, i) => utc(1771 + i, 0, 1)));
  const yearsFrom = (first: number) =>
    timeTicks(all.slice(first), 40, 255 - first, barWidth, '12M', NY, 'en-GB').map(({ label }) => label);
  const later = (labels: string[], from: number) => labels.filter((label) => Number(label) > from);
  const shown = later(yearsFrom(9), 1840);
  expect(shown.length).toBeGreaterThan(1);
  expect(later(yearsFrom(0), 1840)).toEqual(shown);
});

it('keeps the years when older bars of a year come, where only one has a label', () => {
  const all = barsAt(Array.from({ length: 177 }, (_, i) => utc(1850 + i, 0, 1)));
  const yearsFrom = (first: number) =>
    timeTicks(all.slice(first), 115 - first, 176 - first, 1, '12M', NY, 'en-GB').map(({ label }) => label);
  expect([yearsFrom(10), yearsFrom(0)]).toEqual([['2016'], ['2016']]);
});

it('names a bar in a sentence', () => {
  const time = utc(2026, 2, 9, 19, 55);
  const texts = (locale: string) =>
    (['1D', '1W', '1M', '5m', '1h'] as const).map((interval) => formatBar(time, interval, NY, locale));
  expect(texts('en-US')).toEqual([
    'Mar 9, 2026',
    'Mar 9, 2026',
    'Mar 2026',
    'Mar 9, 2026, 15:55',
    'Mar 9, 2026, 15:55',
  ]);
  expect(texts('en-GB')).toEqual(['9 Mar 2026', '9 Mar 2026', 'Mar 2026', '9 Mar 2026, 15:55', '9 Mar 2026, 15:55']);
  expect(texts('pl')).toEqual(['9 mar 2026', '9 mar 2026', 'mar 2026', '9 mar 2026, 15:55', '9 mar 2026, 15:55']);
});

it('the first of January as a daily bar has the year of its date, in every time zone', () => {
  vi.useFakeTimers({ now: utc(2026, 5, 15) });
  const at = (time: number) => formatTime(time, '1D', NY, 'en-US', 'needed');
  expect([at(utc(2026, 0, 1)), at(utc(2026, 0, 2)), at(utc(2027, 0, 1))]).toEqual(['Jan 1', 'Jan 2', 'Jan 1, 2027']);
  vi.useRealTimers();
});

it('has the year only when it is needed', () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 23, 30) });
  const at = (time: number, zone = 'UTC') => formatTime(time, '1m', zone, 'en-US', 'needed');
  expect([at(Date.UTC(2026, 0, 5, 9)), at(Date.UTC(2025, 11, 31, 9))]).toEqual(['Jan 5, 09:00', 'Dec 31, 2025, 09:00']);
  // There it is 2027 already.
  expect(at(Date.UTC(2026, 0, 5, 9), 'Asia/Tokyo')).toBe('Jan 5, 2026, 18:00');
  vi.useRealTimers();
});
