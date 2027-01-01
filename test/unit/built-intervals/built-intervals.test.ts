import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { builtIntervals, type BuiltFrom } from '../../../src/built-intervals.ts';
import type { Bar, Interval, SymbolInfo, TradingHours } from '../../../src/types.ts';
import { SimulatedDatafeed } from '../../helpers/simulated-datafeed.ts';

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const { signal } = new AbortController();
const share: TradingHours = {
  week: {
    mon: ['09:30-16:00'],
    tue: ['09:30-16:00'],
    wed: ['09:30-16:00'],
    thu: ['09:30-16:00'],
    fri: ['09:30-16:00'],
  },
};
const flat = (time: number, price: number): Bar => ({
  time,
  open: price,
  high: price,
  low: price,
  close: price,
  volume: 1,
});
const infoOf = (change: Partial<SymbolInfo> = {}): SymbolInfo => ({
  id: 'X',
  name: 'X',
  tickSize: 0.01,
  timezone: 'America/New_York',
  intervals: ['1m', '1h', '1D'],
  hours: share,
  ...change,
});
async function offered(from: BuiltFrom, change?: Partial<SymbolInfo>) {
  return (await builtIntervals(new SimulatedDatafeed([], infoOf(change)), from).resolveSymbol('X', signal)).intervals;
}
/** All bars of `interval`, page by page to the start of the history, as a chart asks for them. */
async function allBars(past: Bar[], change: Partial<SymbolInfo>, interval: Interval, source: Interval) {
  const datafeed = builtIntervals(new SimulatedDatafeed(past, infoOf(change)), { [interval]: source } as BuiltFrom);
  const symbol = await datafeed.resolveSymbol('X', signal);
  let bars: readonly Bar[] = [];
  for (let page = bars; ; bars = [...page, ...bars]) {
    page = await datafeed.getBars({ symbol, interval, limit: 100, ...(bars[0] && { before: bars[0].time }) }, signal);
    if (!page.length) {
      break;
    }
  }
  return bars.map(({ time, open, close, volume }) => [new Date(time).toISOString().slice(0, 10), open, close, volume]);
}
/** From daily bars, each at the price of its place in the list. */
const fromDays = (interval: Interval, days: readonly string[], hours: TradingHours = share) =>
  allBars(
    days.map((day, at) => flat(Date.parse(day), at + 1)),
    { hours },
    interval,
    '1D',
  );

const impossible: [Interval, Interval][] = [
  ...([
    ['5m', '2m'],
    ['5m', '5m'],
    ['1m', '5m'],
    ['1h', '1D'],
    ['2D', '1D'],
    ['48h', '1h'],
  ] as [Interval, Interval][]),
  ...([
    ['1W', '1h'],
    ['2W', '1D'],
    ['1M', '1W'],
    ['3M', '1W'],
    ['3M', '1h'],
    ['3M', '2M'],
    ['3M', '3M'],
    ['1M', '3M'],
  ] as [Interval, Interval][]),
];
test.each(impossible)('%s cannot be built from %s', (target, source) => {
  expect(() => builtIntervals(new SimulatedDatafeed([], infoOf()), { [target]: source } as BuiltFrom)).toThrow(
    new RangeError(`"${target}" cannot be built from "${source}"`),
  );
});

test('names an interval that is built itself', () => {
  const datafeed = new SimulatedDatafeed([], infoOf());
  expect(() => builtIntervals(datafeed, { '5m': '1m', '15m': '5m' })).toThrow(
    '"15m" is built from "5m", which is built too',
  );
});

test('offers what the symbol lacks and has the bars for', async () => {
  expect(await offered({ '5m': '1m', '1h': '1m', '30s': '1s', '1W': '1D', '3M': '1M' })).toEqual([
    '1m',
    '1h',
    '1D',
    '5m',
    '1W',
  ]);
  // One that a page leaves out in its list.
  expect(await offered({ '5m': '1m', '15m': undefined })).toEqual(['1m', '1h', '1D', '5m']);
  expect(warn).not.toHaveBeenCalled();
});

test('without hours only months are built, and the console says why, once', async () => {
  const datafeed = builtIntervals(new SimulatedDatafeed([], infoOf({ hours: undefined })), { '5m': '1m', '1M': '1D' });
  for (let i = 0; i < 2; i++) {
    expect((await datafeed.resolveSymbol('X', signal)).intervals).toEqual(['1m', '1h', '1D', '1M']);
  }
  expect(warn.mock.calls).toEqual([[expect.stringMatching(/5m of "X" is not built.* Its hours: there are none$/)]]);
});

test('no bar is built from one that reaches over the start of a session', async () => {
  expect(await offered({ '4h': '1h' })).toEqual(['1m', '1h', '1D']);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('a 1h bar can reach over the start of a session'));
});

test('the bars of its own come through as they are, for its own symbol object', async () => {
  const past = [flat(0, 1), flat(60_000, 2)];
  const info = infoOf();
  const feed = new SimulatedDatafeed(past, info);
  const datafeed = builtIntervals(feed, { '5m': '1m' });
  const symbol = await datafeed.resolveSymbol('X', signal);
  expect(await datafeed.getBars({ symbol, interval: '1m', limit: 10 }, signal)).toEqual(past);
  await datafeed.getBars({ symbol, interval: '5m', limit: 10 }, signal);
  const heard: Bar[] = [];
  const end = datafeed.subscribeBars(
    { symbol, interval: '1m' },
    { onBar: (bar) => heard.push(bar), onDisconnect() {}, onReconnect() {} },
  );
  feed.tick(flat(120_000, 3));
  end();
  feed.tick(flat(180_000, 4));
  expect(heard).toEqual([flat(120_000, 3)]);
  expect(feed.symbols.length).toBeGreaterThan(2);
  expect(feed.symbols.every((each) => each === info)).toBe(true);
});

test('a broken symbol goes to the chart, which says what is wrong with it', async () => {
  const broken = infoOf({ tickSize: 0 });
  expect(await builtIntervals(new SimulatedDatafeed([], broken), { '5m': '1m' }).resolveSymbol('X', signal)).toBe(
    broken,
  );
});

test('a week begins on Monday, and a month on its first day of trading', async () => {
  const days = ['2026-01-29', '2026-01-30', '2026-02-02', '2026-02-03', '2026-02-09'];
  expect(await fromDays('1W', days)).toEqual([
    ['2026-01-26', 1, 2, 2],
    ['2026-02-02', 3, 4, 2],
    ['2026-02-09', 5, 5, 1],
  ]);
  expect((await fromDays('1M', days)).map(([month, ...rest]) => [String(month).slice(0, 7), ...rest])).toEqual([
    ['2026-01', 1, 2, 2],
    ['2026-02', 3, 5, 3],
  ]);
});

test('a week begins on Sunday where that is a day of trading and Saturday is none', async () => {
  const day = ['10:00-15:00'];
  const days = ['2026-02-05', '2026-02-08', '2026-02-09']; // Thursday, Sunday, Monday
  expect(await fromDays('1W', days, { week: { sun: day, mon: day, tue: day, wed: day, thu: day } })).toEqual([
    ['2026-02-01', 1, 1, 1],
    ['2026-02-08', 2, 3, 2],
  ]);
  expect(await fromDays('1W', days, '24/7')).toEqual([
    ['2026-02-02', 1, 2, 2],
    ['2026-02-09', 3, 3, 1],
  ]);
});

test('a day begins on the evening before where the session does', async () => {
  const night = ['18:00-17:00'];
  const hours: TradingHours = { week: { mon: night, tue: night, wed: night, thu: night, fri: night } };
  // 17:00 of Monday in New York is the end of its session, and 18:00 the start of that of Tuesday.
  const past = ['2026-02-02T21:59Z', '2026-02-02T23:00Z', '2026-02-03T21:59Z'].map((time, at) =>
    flat(Date.parse(time), at + 1),
  );
  const bars = await allBars(past, { intervals: ['1m'], hours }, '1D', '1m');
  expect(bars).toEqual([
    ['2026-02-02', 1, 1, 1],
    ['2026-02-03', 2, 3, 2],
  ]);
});

test('on a holiday, a half day and a Saturday with trading the bars follow the exceptions', async () => {
  const hours: TradingHours = {
    ...share,
    exceptions: { '2026-02-03': [], '2026-02-04': ['11:00-13:00'], '2026-02-07': ['10:00-12:00'] },
  };
  // 09:30, 11:00 and 12:59 in New York on Monday, Tuesday, Wednesday and Saturday.
  const past = ['2026-02-02', '2026-02-03', '2026-02-04', '2026-02-07']
    .flatMap((day) => ['14:30', '16:00', '17:59'].map((time) => `${day}T${time}Z`))
    .map((time, at) => flat(Date.parse(time), at + 1));
  const bars = await allBars(past, { intervals: ['1m'], hours }, '1D', '1m');
  expect(bars).toEqual([
    ['2026-02-02', 1, 3, 3],
    ['2026-02-04', 8, 9, 2],
    ['2026-02-07', 11, 11, 1],
  ]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('has bars outside its session'));
});
