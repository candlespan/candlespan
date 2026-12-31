import { expect, test } from 'vitest';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import { sourceFor } from '../../../src/tradingview/intervals.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import type { Interval } from '../../../src/types.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';

test.each<[Interval, Interval[], Interval | null]>([
  ['15m', ['1m', '5m', '1h'], '5m'],
  ['4h', ['1m', '1h'], '1h'],
  ['4h', ['1h', '1m'], '1h'],
  ['2h', ['30m', '45m'], '30m'],
  ['7m', ['5m'], null],
  ['1m', ['1s'], null],
  ['15m', ['1h'], null],
  ['30s', ['1s', '10s', '1m'], '10s'],
  ['1W', ['1D'], '1D'],
  ['1W', ['1h', '1D'], '1D'],
  ['12M', ['1D'], '1D'],
  ['1M', ['1D', '1W'], '1D'],
  ['1W', ['2D'], null],
  ['3D', ['1D'], null],
  ['2W', ['1D', '1W'], null],
  ['1D', ['1h'], null],
  ['24h', ['1h'], '1h'],
  ['48h', ['1h'], null], // every day restarts the count, so this would show days
])('%s from %j', (target, served, source) => {
  expect(sourceFor(target, served, [0])).toBe(source);
});

// Bars that a datafeed counts on the clock, like hours at 09:00 and 10:00, must not reach over the start of a session.
const ALL: Interval[] = ['1m', '5m', '15m', '30m', '1h'];
test.each<[string, string | undefined, Interval, Interval[], Interval | null]>([
  ['0930-1600', undefined, '4h', ALL, '30m'],
  ['0930-1600', undefined, '1h', ['1m', '5m', '15m', '30m'], '30m'],
  ['0930-1600', undefined, '4h', ['1h'], null],
  ['0900-1630', undefined, '4h', ALL, '1h'],
  ['0915-1530', undefined, '4h', ALL, '15m'],
  ['1700-1600', undefined, '4h', ALL, '1h'], // starts on the day before
  ['1730F2-1600', undefined, '4h', ALL, '30m'],
  ['0900-1130,1230-1500', undefined, '4h', ALL, '30m'], // every session of a day
  ['0900-1630|0920-1400:2', undefined, '4h', ALL, '5m'], // on every day of the week
  ['0900-1630', '1001-1300:20261127', '4h', ALL, '1m'], // corrections included
  ['0900-1630', undefined, '1W', ['1h', '1D'], '1D'],
  ['0931-1600', undefined, '1M', ['1D'], '1D'],
])('session %s with corrections %s: %s from %j', (session, corrections, target, served, source) => {
  const calendar = parseSession(session, corrections, 'America/New_York')!;
  expect(sourceFor(target, served, calendar.starts)).toBe(source);
});

/** The resolution that a symbol which trades around the clock is asked for, or null if `target` is not offered. */
async function askedFor(timezone: string, target: string, multipliers: string[]) {
  const feed = new FakeForeignDatafeed();
  Object.assign(feed.symbol, {
    session: '24x7',
    timezone,
    supported_resolutions: [target],
    intraday_multipliers: multipliers,
  });
  const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
  const { signal } = new AbortController();
  const symbol = await datafeed.resolveSymbol('X', signal);
  const interval = symbol.intervals[0];
  if (!interval) {
    return null;
  }
  await datafeed.getBars({ symbol, interval, limit: 1000, before: Date.UTC(2026, 5, 1) }, signal);
  return feed.requests[0]!.resolution;
}

// A vendor that counts its hours in UTC has 4h bars at 01:00 and 05:00 in Tokyo.
test.each([
  ['Asia/Tokyo', '720', ['60', '240'], '60'],
  ['Asia/Tokyo', '720', ['180', '240'], '180'], // three hours fit into nine
  ['Asia/Tokyo', '720', ['240'], null],
  ['Europe/London', '720', ['60', '240'], '60'], // in summer only
  ['America/Santiago', '720', ['60', '240'], '60'], // in January only, when it has summer
  ['Asia/Kolkata', '240', ['30', '60'], '30'],
  ['Asia/Kolkata', '240', ['60'], null],
  ['Etc/UTC', '720', ['60', '240'], '240'],
])(
  '%s: %s from %j, which begin at the same time in UTC and on the clock of the exchange',
  async (timezone, target, multipliers, source) => {
    expect(await askedFor(timezone, target, multipliers)).toBe(source);
  },
);

test('an unknown timezone is left to the loader, which reports it', async () => {
  const timezone = 'Mars/Olympus';
  const feed = new FakeForeignDatafeed();
  Object.assign(feed.symbol, { session: '24x7', timezone });
  const resolved = fromTradingViewDatafeed(feed, { builtIntervals: true }).resolveSymbol(
    'X',
    new AbortController().signal,
  );
  await expect(resolved).resolves.toMatchObject({ timezone });
});
