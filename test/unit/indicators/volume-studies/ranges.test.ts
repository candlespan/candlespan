// Which bars a profile or an anchored VWAP counts. A bar too many or too few is a wrong number that nobody sees.
import { describe, expect, test } from 'vitest';
import { Picked, type Place } from '../../../../src/indicators/volume-studies/picked.ts';
import { Days, type Data } from '../../../../src/indicators/volume-studies/ranges.ts';
import type { Interval, TradingHours } from '../../../../src/types.ts';
import { at } from '../../../helpers/studies-chart.ts';

const m = 60_000;
const h = 60 * m;
const day = 24 * h;

const dataOf = (
  interval: Interval,
  times: readonly number[],
  {
    complete = true,
    id = 'ACME',
    ...symbol
  }: { complete?: boolean; id?: string; timezone?: string; hours?: TradingHours } = {},
) =>
  ({
    bars: times.map((time) => at(time, 10, 10, 1)),
    interval,
    complete,
    waited: 0,
    symbol: { id, name: id, tickSize: 1, timezone: 'UTC', intervals: [interval], ...symbol },
  }) as Data;
const every = (step: number, count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i * step);
const viewOf = ({ bars }: Data, from = 0) => ({ from, to: bars.length - 1, barWidth: 10 });
const find = (data: Data, place: Place) => new Picked().find(data, viewOf(data), place);

describe('the bars that a trader has picked', () => {
  test('without an end they go on until the newest one, also on another interval', () => {
    expect(find(dataOf('1h', every(h, 10)), { from: 3 * h, interval: '1h' })).toEqual({ ranges: [{ from: 3, to: 9 }] });
    expect(find(dataOf('30m', every(30 * m, 10)), { from: 3 * h, interval: '1h' })).toEqual({
      ranges: [{ from: 6, to: 9 }],
    });
    // The first one that is loaded is one like the others.
    expect(find(dataOf('1h', every(h, 10)), { from: 0, to: 0, interval: '1h' })).toEqual({
      ranges: [{ from: 0, to: 0 }],
    });
    // Of the interval of now, if nobody has written down another one.
    expect(find(dataOf('1h', every(h, 10)), { from: 3 * h, to: 4 * h })).toEqual({ ranges: [{ from: 3, to: 4 }] });
  });

  test('a week that begins on Sunday has five days of trading on days, and not the Sunday after it', () => {
    const open = ['10:00-15:00'];
    const hours: TradingHours = { week: { sun: open, mon: open, tue: open, wed: open, thu: open } };
    // Day 3 was the first Sunday of 1970. Friday and Saturday are closed.
    const times = every(day, 21, 3 * day).filter((_, i) => i % 7 < 5);
    const second = { from: 10 * day, to: 10 * day, interval: '1W' } as const;
    expect(find(dataOf('1D', times, { hours }), second)).toEqual({ ranges: [{ from: 5, to: 9 }] });
    // Without hours it could be a week of futures, which ends with the Sunday after it.
    expect(find(dataOf('1D', times), second)).toEqual({ ranges: [{ from: 5, to: 10 }] });
  });

  test('before anything is loaded there is nothing, and nothing is wrong', () => {
    expect(find(dataOf('1h', [], { complete: false }), { from: 3 * h, interval: '1h' })).toEqual({ ranges: [] });
    expect(find(dataOf('1h', every(h, 3)), {})).toEqual({ ranges: [] });
  });

  test.each<[string, Interval, readonly number[], Place, object]>([
    [
      'longer bars that begin and end with them',
      '2h',
      every(2 * h, 5),
      { from: 2 * h, to: 5 * h, interval: '1h' },
      { ranges: [{ from: 1, to: 2 }] },
    ],
    [
      'a longer bar that begins before them',
      '2h',
      every(2 * h, 5),
      { from: 3 * h, to: 5 * h, interval: '1h' },
      { ranges: [], problem: { text: 'drawn on {interval}', interval: '1h' } },
    ],
    [
      'a longer bar that ends after them',
      '2h',
      every(2 * h, 5),
      { from: 2 * h, to: 4 * h, interval: '1h' },
      { ranges: [], problem: { text: 'drawn on {interval}', interval: '1h' } },
    ],
    [
      'also if it is the first one that is loaded',
      '2h',
      every(2 * h, 5),
      { from: 0, to: 0, interval: '1h' },
      { ranges: [], problem: { text: 'drawn on {interval}', interval: '1h' } },
    ],
    [
      'days for hours',
      '1D',
      every(day, 5),
      { from: day, interval: '1h' },
      { ranges: [], problem: { text: 'drawn on {interval}', interval: '1h' } },
    ],
    [
      'hours for days',
      '1h',
      every(h, 72),
      { from: day, interval: '1D' },
      { ranges: [], problem: { text: 'drawn on {interval}', interval: '1D' } },
    ],
    [
      'shorter ones, with all of the last bar',
      '15m',
      every(15 * m, 20),
      { from: h, to: 2 * h, interval: '1h' },
      { ranges: [{ from: 4, to: 11 }] },
    ],
    [
      'shorter ones, where the first minutes had no trade',
      '15m',
      [0, h + 15 * m, h + 45 * m, 2 * h],
      { from: h, to: h, interval: '1h' },
      { ranges: [{ from: 1, to: 2 }] },
    ],
    [
      'shorter ones that begin within the first picked bar, with nothing before them',
      '15m',
      [h + 15 * m, 2 * h],
      { from: h, to: 2 * h, interval: '1h' },
      { ranges: [{ from: 0, to: 1 }] },
    ],
    [
      'a picked bar without a trade',
      '15m',
      [0, 2 * h],
      { from: h, to: h, interval: '1h' },
      { ranges: [], problem: { text: 'no bar at {date}', date: h, isGone: true } },
    ],
    [
      'a first one without a trade, although the next one has some',
      '15m',
      [0, 2 * h, 3 * h],
      { from: h, to: 2 * h, interval: '1h' },
      { ranges: [], problem: { text: 'no bar at {date}', date: h, isGone: true } },
    ],
    [
      'a last one without a trade',
      '15m',
      [0, h, 3 * h],
      { from: h, to: 2 * h, interval: '1h' },
      { ranges: [], problem: { text: 'no bar at {date}', date: 2 * h, isGone: true } },
    ],
  ])('on another interval: %s', (_, interval, times, place, found) => {
    expect(find(dataOf(interval, times), place)).toEqual(found);
  });

  test('one before the start of all history is gone', () => {
    const gone = { ranges: [], problem: { text: 'no bar at {date}', date: h, isGone: true } };
    expect(find(dataOf('1h', every(h, 5, 3 * h)), { from: h, interval: '1h' })).toEqual(gone);
    expect(find(dataOf('15m', every(15 * m, 5, 2 * h)), { from: h, interval: '1h' })).toEqual(gone);
  });

  test('older bars are asked for up to five pages, and then the chart can go there. Another symbol begins anew', () => {
    const picked = new Picked();
    const look = (first: number, id = 'ACME', from = h) => {
      const data = dataOf('1h', every(h, 5, first), { complete: false, id });
      const { problem } = picked.find(data, viewOf(data, 2), { from, interval: '1h' });
      return problem ?? picked.history;
    };
    // The same page again, as with every price, is none that was asked for.
    expect([100, 100, 100, 90, 80, 70, 60].map((first) => look(first * h))).toEqual([3, 3, 3, 3, 3, 3, 3]);
    expect(look(50 * h)).toEqual({ text: 'starts at {date}', date: h, isFar: true });
    expect([look(50 * h, 'OTHER'), look(50 * h, 'OTHER', 2 * h)]).toEqual([3, 3]);
    // Once they are there it asks for no more.
    const data = dataOf('1h', every(h, 5), { complete: false });
    expect([picked.find(data, viewOf(data), { from: h, interval: '1h' }), picked.history]).toEqual([
      { ranges: [{ from: 1, to: 4 }] },
      0,
    ]);
  });
});

describe('the bars of each day', () => {
  const daysOf = (days: Days, data: Data, from = 0) => days.find(data, viewOf(data, from));

  test('one that is only partly in view is counted whole', () => {
    expect(daysOf(new Days(), dataOf('1h', every(h, 60)), 30).ranges).toEqual([
      { from: 24, to: 47 },
      { from: 48, to: 59 },
    ]);
  });

  test('of a day whose beginning is not loaded the part in view is said, and that much history is asked for', () => {
    const days = new Days();
    const data = dataOf('1h', every(h, 40, 12 * h), { complete: false });
    expect(daysOf(days, data, 5)).toEqual({
      ranges: [
        { from: 12, to: 35 },
        { from: 36, to: 39 },
      ],
      cut: { from: 5, to: 11 },
    });
    const asked = days.history;
    expect(daysOf(days, data, 0).cut).toEqual({ from: 0, to: 11 });
    expect(asked - days.history).toBe(5);
    // Nothing but that day is in view.
    expect(days.find(data, { from: 2, to: 6, barWidth: 10 })).toEqual({ ranges: [], cut: { from: 2, to: 6 } });
    expect(daysOf(days, data, 20).cut).toBeUndefined();
    expect(asked).toBeGreaterThan(days.history);
  });

  test('another symbol with bars at the same times has the days of its own market', () => {
    const days = new Days();
    const times = every(h, 48);
    const starts = (data: Data) => daysOf(days, data).ranges.map(({ from }) => from);
    expect(starts(dataOf('1h', times))).toEqual([0, 24]);
    expect(starts(dataOf('1h', times, { timezone: 'Asia/Tokyo' }))).toEqual([0, 15, 39]);
    expect(starts(dataOf('1h', times))).toEqual([0, 24]);
  });

  test('as many bars at other times are other days', () => {
    const days = new Days();
    const starts = (from: number) => daysOf(days, dataOf('1h', every(h, 48, from))).ranges.map((range) => range.from);
    expect([starts(0), starts(6 * h), starts(0)]).toEqual([
      [0, 24],
      [0, 18, 42],
      [0, 24],
    ]);
    // The first ones are the same, and then an hour without a trade is missing.
    expect(
      daysOf(days, dataOf('1h', [...every(h, 23), ...every(h, 25, 24 * h)])).ranges.map((range) => range.from),
    ).toEqual([0, 23, 47]);
  });
});
