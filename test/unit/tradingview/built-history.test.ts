import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildFeed } from '../../../src/building/built-feed.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import { warnOnce } from '../../../src/building/warn-once.ts';
import { wholePeriods } from '../../../src/building/whole-periods.ts';
import type { Bar, Interval, SymbolInfo } from '../../../src/types.ts';
import { ArrayDatafeed } from '../../helpers/array-datafeed.ts';
import { bar, generateBars } from '../../helpers/bars.ts';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const M = 60_000;
const signal = new AbortController().signal;
const symbol: SymbolInfo = { id: 'AAPL', name: 'AAPL', tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['15m'] };
const always = parseSession('24x7', undefined, 'Etc/UTC');
const stock = parseSession('0930-1600', undefined, 'America/New_York');

const at = (time: string) => Date.parse(`2026-01-07T${time}Z`); // a Wednesday
const minutes = (from: string, to: string) => generateBars((at(to) - at(from)) / M, { start: at(from) });

function setup(
  bars: Bar[],
  interval: Interval,
  { source = '1m' as Interval, calendar = always, cap = Infinity, limit = 1000 } = {},
) {
  const feed = new ArrayDatafeed(bars, cap);
  const built = buildFeed(feed, source, calendar, warnOnce());
  const page = (before?: number) =>
    built.getBars({ symbol, interval, limit, ...(before === undefined ? {} : { before }) }, signal);
  const times = async (before?: number) =>
    (await page(before)).map((b) => new Date(b.time).toISOString().slice(11, 16));
  return { feed, page, times };
}

test('a page is built from at most 5,000 small bars and holds only whole bars', async () => {
  const bars = generateBars(10_000, { start: at('00:00') });
  const t = setup(bars, '1h');
  const page = await t.page();
  expect(t.feed.requests).toEqual([{ interval: '1m', before: Infinity, limit: 5000 }]);
  // 5,000 minutes are 83 hours and 20 minutes, and the last 40 minutes are of the open hour.
  expect(page).toHaveLength(83);
  const first = bars.filter((b) => b.time >= page[0]!.time && b.time < page[0]!.time + 60 * M);
  expect(first).toHaveLength(60);
  expect(page[0]).toEqual({
    time: at('00:00') + 84 * 60 * M,
    open: first[0]!.open,
    high: Math.max(...first.map((b) => b.high)),
    low: Math.min(...first.map((b) => b.low)),
    close: first.at(-1)!.close,
    volume: first.reduce((sum, b) => sum + b.volume!, 0),
  });
});

test.each<[Interval, Interval, number, number]>([
  ['2m', '1m', 1000, 2000],
  ['4h', '1m', 1, 480], // two bars, so that one is whole
  ['4h', '1h', 1000, 4000],
  ['1W', '1D', 10, 70],
  ['12M', '1D', 1, 720],
])('%s from %s with limit %i asks for %i', async (interval, source, limit, size) => {
  const t = setup([], interval, { source, limit });
  await t.page();
  expect(t.feed.requests[0]).toEqual({ interval: source, before: Infinity, limit: size });
});

test('the oldest bar is left out when it may be incomplete, and the next page has it whole', async () => {
  const bars = minutes('10:00', '11:00');
  const t = setup(bars, '15m', { cap: 40 });
  const page = await t.page(); // from 10:20
  expect(page.map((b) => b.time)).toEqual([at('10:30'), at('10:45')]);
  const older = await t.page(page[0]!.time);
  expect(older.map((b) => b.time)).toEqual([at('10:00'), at('10:15')]);
  expect(older[1]).toMatchObject({ open: bars[15]!.open, close: bars[29]!.close });
});

test('the start of history', async () => {
  const t = setup(minutes('10:07', '10:40'), '15m');
  expect(await t.times()).toEqual(['10:15', '10:30']);
  // Nothing is older than 10:07, so this is all there is of the first bar.
  expect(await t.times(at('10:15'))).toEqual(['10:00']);
  expect(await t.times(at('10:00'))).toEqual([]);
});

test('asks for older bars until one bar is whole', async () => {
  const t = setup(minutes('10:00', '12:00'), '1h', { cap: 25 });
  expect(await t.times()).toEqual(['11:00']);
  expect(t.feed.requests.map((r) => r.before)).toEqual([Infinity, at('11:35'), at('11:10')]);
});

test('gives up with an error after 20 requests, so no history is cut off and nothing loops', async () => {
  const t = setup(minutes('10:00', '12:00'), '1h', { cap: 1 });
  await expect(t.page()).rejects.toThrow('No whole 1h bar in 20 requests');
  expect(t.feed.requests).toHaveLength(20);
});

test('a datafeed that ignores before is an error, not the end of history', async () => {
  const t = setup([], '1h');
  const bars = minutes('10:20', '10:40');
  t.feed.getBars = async () => bars;
  for (const before of [undefined, at('11:00'), at('10:00')]) {
    await expect(t.page(before)).rejects.toMatchObject({
      code: 'invalid-data',
      message: expect.stringContaining('newer than `before`'),
    });
  }
});

test('an answer that has older bars and newer ones too is used', async () => {
  const t = setup([], '1h');
  t.feed.getBars = async () => minutes('09:30', '11:10');
  expect(await t.times(at('11:00'))).toEqual(['10:00']);
});

test('a page with only the bar at before itself ends history', async () => {
  const t = setup([], '1h');
  t.feed.getBars = async ({ before = Infinity }) => minutes('10:20', '10:40').filter(({ time }) => time <= before);
  expect(await t.times()).toEqual(['10:00']);
  expect(await t.times(at('10:20'))).toEqual([]);
});

test('a bar is whole when an older small bar shows that nothing is missing before its first one', async () => {
  // No trade at 14:30 and 14:31, but the page reaches back to 14:29.
  const t = setup([bar(at('14:29')), bar(at('14:32')), bar(at('14:50'))], '15m', { calendar: stock });
  expect(await t.times()).toEqual(['14:30', '14:45']);
  expect(t.feed.requests).toHaveLength(1);
});

test.each(['0900-1100,1300-1500', '1300-1500,0900-1100'])(
  'a day opens with its earliest session, in whatever order the feed tells them: %s',
  async (session) => {
    const hours = [-15, -14, -11, -10, 9, 10, 13, 14].map((hour, i) => bar(at('00:00') + hour * 60 * M, 50 + i));
    // The page begins at the second hour of Tuesday.
    const t = setup(hours, '1D', { source: '1h', calendar: parseSession(session, undefined, 'Etc/UTC'), cap: 7 });
    const page = await t.page();
    expect(page.map(({ time, open }) => [time, open])).toEqual([[at('00:00'), hours[4]!.open]]);
    expect((await t.page(page[0]!.time)).map(({ open }) => open)).toEqual([hours[0]!.open]);
  },
);

test('small bars outside the session are left out with one warning', async () => {
  const t = setup(minutes('13:00', '15:00'), '15m', { calendar: stock });
  expect(await t.times()).toEqual(['14:30', '14:45']);
  await t.page();
  expect(console.warn).toHaveBeenCalledTimes(1);
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('AAPL'));
});

// Midnight in Warsaw is 22:00 UTC of the day before, midnight in New York 04:00 UTC of the same day.
test.each([
  ['00:00 UTC', 0, 0],
  ['midnight in Warsaw', -2, 1],
  ['midnight in New York', 4, 1],
])(
  'days that are stamped at %s make weeks and months, with one warning if that is not 00:00 UTC',
  async (_name, hours, warnings) => {
    const days = Array.from({ length: 90 }, (_, day) => bar(Date.UTC(2026, 3, 1 + day, hours)));
    for (const interval of ['1W', '1M'] as const) {
      const t = setup(days, interval, { source: '1D' });
      vi.mocked(console.warn).mockClear();
      expect(await t.page()).not.toEqual([]);
      await t.page();
      expect(vi.mocked(console.warn).mock.calls).toEqual(
        Array(warnings).fill([expect.stringContaining('"AAPL" do not open at 00:00 UTC')]),
      );
    }
  },
);

test('a history that starts and ends within one bar has no small bars from after the session', async () => {
  const feed = new ArrayDatafeed(minutes('20:58', '21:30'));
  const startOf = (time: number) => stock!.find(time)?.start ?? null;
  const bars = await wholePeriods(feed, '1m', { symbol, interval: '4h', limit: 1000 }, startOf, signal);
  expect(bars.map((b) => b.time)).toEqual([at('20:58'), at('20:59')]);
});

test('a page without any bar inside a session goes on to older ones', async () => {
  const t = setup([...minutes('14:30', '15:00'), ...minutes('21:00', '23:00')], '15m', { calendar: stock, cap: 60 });
  expect(await t.times()).toEqual(['14:30', '14:45']);
});

test('weeks from days', async () => {
  const day = (n: number) => bar(Date.UTC(2026, 0, n));
  const t = setup([5, 6, 7, 8, 9, 12, 13, 14].map(day), '1W', { source: '1D', calendar: null, cap: 7 });
  const page = await t.page(); // from January 6
  expect(page.map((b) => b.time)).toEqual([day(12).time]);
  expect((await t.page(page[0]!.time)).map((b) => b.time)).toEqual([day(5).time]);
});

test.each<[string, unknown]>([
  ['not a list', { s: 'error' }],
  ['a bar that is not a bar', [bar(at('10:00')), null]],
  ['a price that is not a number', [{ ...bar(at('10:00')), close: '12' }]],
  ['bars in the wrong order', [bar(at('10:01')), bar(at('10:00'))]],
])('%s is passed on for the loader to report', async (_name, junk) => {
  const t = setup([], '15m');
  t.feed.getBars = async () => junk as Bar[];
  expect(await t.page()).toBe(junk);
  expect(await t.page(at('11:00'))).toBe(junk);
});

test('an aborted request stops asking', async () => {
  const controller = new AbortController();
  const t = setup(minutes('10:00', '12:00'), '1h', { cap: 1 });
  const page = buildFeed(t.feed, '1m', always, warnOnce()).getBars(
    { symbol, interval: '1h', limit: 1000 },
    controller.signal,
  );
  controller.abort();
  await expect(page).rejects.toThrow('aborted');
  expect(t.feed.requests).toHaveLength(1);
});

test('an error is passed on', async () => {
  const t = setup([], '1h');
  t.feed.getBars = () => Promise.reject(new Error('boom'));
  await expect(t.page()).rejects.toThrow('boom');
});
