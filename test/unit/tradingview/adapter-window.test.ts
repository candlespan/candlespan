import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Bar, Interval } from '../../../src/types.ts';
import { answerOldestFirst, at, DAY, holes, M, market, openChart, START, symbol } from '../../helpers/adapter-chart.ts';
import { bar } from '../../helpers/bars.ts';
import { flush, live, tick } from '../../helpers/loader-setup.ts';
import { SimulatedForeignDatafeed } from '../../helpers/simulated-foreign-datafeed.ts';

// The window that the adapter asks for, and answers that do not fill it.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test.each([0, 0.5, 5])('a device clock that is %s minutes slow does not cut off the newest bars', async (slow) => {
  const feed = market(3000, slow * M);
  const { minutes, state } = await openChart(feed, '1m');
  expect(minutes().at(-1)).toBe(3000);
  for (let i = 3000; i < 3010; i++) {
    feed.tick(at(i, 101));
    await tick(60);
  }
  expect([holes(minutes()), state()]).toEqual([[], live]);
});

test('a slow device clock leaves no hole in an interval built from smaller bars', async () => {
  const feed = market(3005, 5 * M);
  const { loader, state } = await openChart(feed, '15m');
  for (let i = 3005; i < 3020; i++) {
    feed.tick(at(i));
    await tick(60);
  }
  expect(state()).toEqual(live);
  expect(loader.bars.at(-2)!.volume).toBe(15); // one per small bar
});

function oldestFirst(cap: number, past = market(5000).past) {
  const feed = market(5000);
  feed.past.splice(0, Infinity, ...past);
  return { feed, periods: answerOldestFirst(feed, cap) };
}

test.each([
  ['1m', 1000],
  ['1m', 500],
  ['15m', 1500],
] as const)('%s from a server that answers with the oldest %d bars of a window', async (interval, cap) => {
  const { feed } = oldestFirst(cap);
  const { loader, minutes, state } = await openChart(feed, interval);
  const step = interval === '1m' ? 1 : 15;
  expect([minutes().at(-1), state()]).toEqual([5000 - (5000 % step), live]);
  feed.tick(at(5000));
  await tick(60);
  feed.tick(at(5001));
  await tick(1);
  loader.needOlder();
  await tick(1);
  expect(holes(minutes(), step)).toEqual([]);
});

test('an answer that is cut although it has all the bars that were asked for', async () => {
  // Closed from minute 2000 to 4500, so the older page needs a wider window, which holds more than 1000 bars.
  const past = market(5000).past.filter((_, minute) => minute < 2000 || minute >= 4500);
  const { feed } = oldestFirst(1000, past);
  const { loader, minutes } = await openChart(feed, '1m');
  loader.needOlder();
  await tick(1);
  expect(holes(minutes())).toEqual(['1999 -> 4500']);
});

// Its bars from before the window say nothing about the end.
test.each([500, 999])('1D from a server that takes dates and answers with the oldest %d bars', async (cap) => {
  const days = Array.from({ length: 3001 }, (_, i) => bar(START + i * DAY));
  vi.setSystemTime(START + 3000 * DAY + 600 * M);
  const feed = new SimulatedForeignDatafeed(days, symbol);
  answerOldestFirst(feed, cap, DAY);
  const { loader, state } = await openChart(feed, '1D');
  expect([loader.bars.at(-1), state()]).toEqual([days.at(-1), live]);
});

test('15m from a server that takes dates and whose limit is just what the adapter asks for', async () => {
  const feed = market(9000);
  answerOldestFirst(feed, 5000, DAY);
  const { minutes, state } = await openChart(feed, '15m');
  expect([minutes().at(-1), state()]).toEqual([9000, live]);
});

test('1M: no month is lost where an answer is cut after a February', async () => {
  const months = Array.from({ length: 200 }, (_, i) => bar(Date.UTC(2010, i, 1)));
  vi.setSystemTime(months.at(-1)!.time + 10 * DAY);
  const feed = new SimulatedForeignDatafeed(months, {
    ...symbol,
    has_weekly_and_monthly: true,
    supported_resolutions: ['1M'],
  });
  answerOldestFirst(feed, 98); // up to 2018-02
  const { loader } = await openChart(feed, '1M');
  expect(loader.bars).toEqual(months);
});

test('a datafeed that calls the error callback for a window without bars, while the market is closed', async () => {
  const feed = market(3000);
  feed.past.splice(-120);
  const { getBars } = feed;
  feed.getBars = (symbol, resolution, period, onResult, onError) => {
    const answer: typeof onResult = (bars, meta) => (bars.length ? onResult(bars, meta) : onError('no data'));
    getBars.call(feed, symbol, resolution, period, answer, onError);
  };
  const { errors, minutes, state } = await openChart(feed, '1m');
  expect([minutes().at(-1), state(), errors]).toEqual([2880, live, []]);
});

test('when the rest cannot be loaded, that is an error and no old price', async () => {
  const { feed } = oldestFirst(500);
  const { getBars } = feed;
  let requests = 0;
  feed.getBars = (...args) => (++requests === 2 ? args[4]('busy') : getBars.apply(feed, args));
  const { errors, minutes, state } = await openChart(feed, '1m');
  expect([minutes(), errors.map(({ message }) => message)]).toEqual([[], ['busy']]);
  await tick(1);
  expect([minutes().at(-1), state()]).toEqual([5000, live]);
});

test('only an answer that ends early costs another request, and that one is small', async () => {
  const { feed, periods } = oldestFirst(Infinity);
  const { loader } = await openChart(feed, '1m');
  loader.needOlder();
  await flush();
  expect(periods).toHaveLength(2);

  feed.past.splice(-120); // nothing has traded for two hours
  await openChart(feed, '1m');
  expect(periods).toHaveLength(4);
  const [page, rest] = periods.slice(2);
  expect(rest).toEqual({ from: at(4880).time / 1000, to: page!.to, countBack: 1000, firstDataRequest: false });
});

test('a datafeed that counts the bars back from the end is asked for the closed time once', async () => {
  const { feed, periods } = oldestFirst(Infinity);
  feed.past.splice(-120);
  feed.getBars = (_symbol, _resolution, period, onResult) => {
    periods.push(period);
    onResult(feed.past.filter(({ time }) => time < period.to * 1000).slice(-period.countBack), { noData: false });
  };
  const { minutes } = await openChart(feed, '1m');
  expect([minutes().length, periods.length]).toEqual([1000, 2]);
});

test('a page that is still cut after 20 more requests is an error and no hole', async () => {
  const { feed, periods } = oldestFirst(10);
  const { errors, minutes } = await openChart(feed, '1m');
  expect(minutes()).toEqual([]);
  expect(periods).toHaveLength(21);
  expect(errors.map(({ code }) => code)).toEqual(['datafeed']);
});

test.each([
  ['null', (bars: Bar[]) => [...bars, null as never], 'must be an object'],
  ['a bar twice', (bars: Bar[]) => [...bars, bars.at(-1)!], 'strictly ascending'],
])('%s in the rest of a cut answer is reported, and nothing is shown', async (_name, broken, reason) => {
  const { feed } = oldestFirst(500);
  const { getBars } = feed;
  let requests = 0;
  feed.getBars = (symbol, resolution, period, onResult, onError) => {
    const answer: typeof onResult = (bars, meta) => onResult(++requests === 2 ? broken(bars) : bars, meta);
    getBars.call(feed, symbol, resolution, period, answer, onError);
  };
  const { errors, minutes } = await openChart(feed, '1m');
  expect(minutes()).toEqual([]);
  expect(errors.map(({ code, message }) => [code, message])).toEqual([
    ['invalid-data', expect.stringContaining(reason)],
  ]);
});

test('closed of a foreign bar goes nowhere, also not from the rest of a cut answer', async () => {
  const { feed, periods } = oldestFirst(
    500,
    market(5000).past.map((each, i) => ({ ...each, closed: i % 2 ? true : 'yes' }) as Bar),
  );
  const { errors, loader, minutes } = await openChart(feed, '1m');
  expect([periods.length > 1, minutes().at(-1), errors]).toEqual([true, 5000, []]);
  expect(loader.bars.filter((each) => 'closed' in each)).toEqual([]);
});

// Its answers look like those of a datafeed that ignores the window, so bars that are all too new are no error.
test.each([
  ['rounds the end of a window up to a day', (to: number) => Math.ceil(to / DAY) * DAY],
  ['takes a start and a limit, but no end', () => Infinity],
])('the history of a server that %s ends at its first bar', async (_name, endOf) => {
  const feed = market(5000);
  feed.past.splice(0, 4500);
  feed.getBars = (_symbol, _resolution, { from, to }, onResult) => {
    const bars = feed.past.filter(({ time }) => time >= from * 1000 && time < endOf(to * 1000)).slice(0, 1000);
    onResult(bars, { noData: !bars.length });
  };
  const { loader, errors, minutes } = await openChart(feed, '1m');
  loader.needOlder();
  await tick(1);
  expect([loader.complete, minutes()[0], errors]).toEqual([true, 4500, []]);
});

// Months differ in length, a trading day can begin on the day before in UTC, and a week can have the date of a later day.

const date = (year: number, month: number, day: number, hour = 0) => Date.UTC(year, month - 1, day, hour);
const days = (count: number, last: number) =>
  Array.from({ length: count }, (_, i) => bar(last - (count - 1 - i) * DAY));
const months = (count: number, last: number, size = 1) =>
  Array.from({ length: count }, (_, i) => bar(Date.UTC(2026, last - 1 - (count - 1 - i) * size, 1)));

function served(past: Bar[], cap: number, now: number) {
  vi.setSystemTime(now);
  const feed = new SimulatedForeignDatafeed(past, {
    ...symbol,
    has_daily: true,
    has_weekly_and_monthly: true,
    supported_resolutions: ['1D', '3D', '1W', '1M', '3M'],
    daily_multipliers: ['1', '3'],
    monthly_multipliers: ['1', '3'],
  });
  return { feed, periods: answerOldestFirst(feed, cap) };
}

const weeks = [...days(50 * 7, date(2026, 2, 8)).filter((_, i) => i % 7 === 0), bar(date(2026, 2, 13))]; // after holidays
test.each<[string, Interval, Bar[], number]>([
  ['a month after a February', '1M', months(51, 3), date(2026, 3, 1, 12)],
  ['a quarter after a short one', '3M', months(51, 4, 3), date(2026, 4, 1, 1)],
  ['a day in Auckland', '1D', days(51, date(2026, 2, 20)), date(2026, 2, 19, 23)],
  ['a day of a future that begins on the evening before', '1D', days(51, date(2026, 2, 20)), date(2026, 2, 19, 5)],
  ['three days in Auckland', '3D', days(153, date(2026, 2, 20)).filter((_, i) => i % 3 === 2), date(2026, 2, 19, 23)],
  ['a week after one that began late', '1W', [...weeks, bar(date(2026, 2, 16))], date(2026, 2, 16, 12)],
])('%s is there when a server stops right before it', async (_name, interval, past, now) => {
  const { feed, periods } = served(past, past.length - 1, now);
  const { loader, state, errors } = await openChart(feed, interval);
  expect([loader.bars.at(-1), loader.bars.length, state(), errors]).toEqual([past.at(-1), past.length, live, []]);
  expect(periods.length).toBeLessThanOrEqual(3); // the page, the rest, and nothing after it
});

test.each(['1D', '1W', '1M'] as const)(
  '%s: one more request for the newest page, and none for an older one',
  async (interval) => {
    const past =
      interval === '1M'
        ? months(600, 3)
        : days(9000, date(2026, 3, 1)).filter((_, i) => interval === '1D' || i % 7 === 6);
    const { feed, periods } = served(past, Infinity, date(2026, 3, 1, 12));
    const { loader } = await openChart(feed, interval);
    expect(periods.map(({ firstDataRequest }) => firstDataRequest)).toEqual([true, false]);
    loader.needOlder();
    await flush();
    expect(periods).toHaveLength(3);
  },
);

test('1D from a server whose limit needs all 20 more requests: the last look is not one too many', async () => {
  const past = days(3000, date(2026, 3, 1));
  const { feed, periods } = served(past, 50, date(2026, 3, 1, 12));
  const { loader, errors } = await openChart(feed, '1D');
  expect([loader.bars.at(-1), errors, periods.length]).toEqual([past.at(-1), [], 22]);
});

test.each([
  [3, 1],
  [4, 2],
])(
  '1D at %d:00 UTC of the day of the last bar: %d requests, because the next trading day can begin from 4:00 on',
  async (hour, requests) => {
    const { feed, periods } = served(days(50, date(2026, 3, 1)), Infinity, date(2026, 3, 1, hour));
    await openChart(feed, '1D');
    expect(periods).toHaveLength(requests);
  },
);
