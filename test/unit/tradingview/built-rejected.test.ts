import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { fromTradingViewDatafeed, type ForeignSymbol } from '../../../src/tradingview.ts';
import { buildBars } from '../../../src/building/build-bars.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import type { Bar, ChartError, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { flush, live, stale, tick } from '../../helpers/loader-setup.ts';
import { SimulatedForeignDatafeed, type Reply } from '../../helpers/simulated-foreign-datafeed.ts';

// Built intervals while the live small bars cannot be used: the price stands still, so the chart must say so.

const M = 60_000;
const DAY = 86_400_000;
const START = Date.UTC(2026, 5, 1); // a Monday
const at = (minute: number, close = 100) => bar(START + minute * M, close);
const calendar = parseSession('24x7', undefined, 'Etc/UTC');

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function chart(past: Bar[], interval: Interval, symbol: Partial<ForeignSymbol>) {
  vi.setSystemTime(past.at(-1)!.time);
  const base = { name: 'X', minmov: 1, pricescale: 100, timezone: 'Etc/UTC', session: '24x7' };
  const feed = new SimulatedForeignDatafeed(past, { ...base, ...symbol });
  const request = vi.spyOn(feed, 'getBars');
  const states: LoaderState[] = [];
  const errors: ChartError[] = [];
  const loader = new Loader(fromTradingViewDatafeed(feed, { builtIntervals: true }), {
    onBars: () => {},
    onState: (state) => states.push(state),
    onError: (error) => errors.push(error),
  });
  loader.load('X', interval);
  await flush();
  /** The listener gets something else than what the datafeed knows. */
  const send = (sent: unknown) => [...feed.listeners.values()].forEach(({ onTick }) => onTick(sent as Bar));
  const truth = () => buildBars(feed.past, interval, calendar);
  return { feed, loader, errors, request, send, truth, last: () => loader.bars.at(-1)!, state: () => states.at(-1) };
}

const quarters = (minutes: number) =>
  chart(
    Array.from({ length: minutes + 1 }, (_, i) => at(i)),
    '15m',
    {
      supported_resolutions: ['1', '15'],
      has_intraday: true,
      intraday_multipliers: ['1'],
    },
  );
/** Weeks from days, up to and including so many days after Monday. */
const weeks = (day: number) =>
  chart(
    Array.from({ length: 20 + day }, (_, i) => bar(START + (i - 19) * DAY)),
    '1W',
    {
      supported_resolutions: ['1D', '1W'],
      has_daily: true,
    },
  );

test('after invalid small bars the open bar is right again, not only until the next tick', async () => {
  const t = await quarters(100);
  t.feed.tick(at(100));
  const lost = [at(101, 150), at(102, 60), at(103), at(104)];
  vi.setSystemTime(START + 104 * M);
  t.feed.past.push(...lost);
  for (const each of lost) {
    t.send({ ...each, close: String(each.close) });
  }
  expect(t.state()).toEqual(stale);
  expect(t.errors).toHaveLength(3);

  t.feed.tick(at(104, 101));
  await tick(1);
  expect(t.state()).toEqual(live);
  expect(t.last()).toMatchObject({ high: 150, low: 60, close: 101 });
  t.feed.tick(at(104, 102));
  expect(t.last()).toMatchObject({ high: 150, low: 60, close: 102 });
  expect(t.loader.bars).toEqual(t.truth());
  expect(t.errors).toHaveLength(3);
});

test('a reset of the datafeed or good small bars in between need no repair of their own', async () => {
  const t = await quarters(100);
  const invalid = (count: number) => {
    for (let i = 0; i < count; i++) {
      t.send({ ...at(100), close: 'x' });
    }
  };
  t.feed.tick(at(100));
  for (let i = 0; i < 5; i++) {
    invalid(2);
    t.feed.tick(at(100, i));
  }
  expect(t.request).toHaveBeenCalledTimes(1);
  invalid(3);
  t.feed.outage([]);
  await tick(1);
  expect(t.request).toHaveBeenCalledTimes(2);
  t.feed.tick(at(100, 50));
  await tick(60);
  expect(t.request).toHaveBeenCalledTimes(2);
  expect(t.last()).toEqual(t.truth().at(-1));
  expect(t.state()).toEqual(live);
});

test('small bars of closed bars only: a small bar came from the future', async () => {
  const t = await quarters(100);
  t.feed.tick(at(100));
  t.send(at(500, 7));
  for (let i = 101; i < 200; i++) {
    t.feed.tick(at(i, i));
  }
  expect(t.last().close).toBe(7);
  expect(t.state()).toEqual(stale);
  expect(t.errors.map((error) => error.code)).toEqual(['invalid-data']);
  expect(t.request).toHaveBeenCalledTimes(1);

  for (let i = 200; i < 500; i++) {
    t.feed.tick(at(i, i));
  }
  vi.setSystemTime(START + 501 * M);
  t.feed.tick(at(500, 130));
  await tick(1);
  t.feed.tick(at(501, 131)); // hours later, so the chart asks for the end of the bar before it
  await tick(1);
  expect(t.state()).toEqual(live);
  expect(t.loader.bars).toEqual(t.truth());
});

test('earlier small bars of the open bar only: a small bar came from the future', async () => {
  const t = await quarters(91);
  t.feed.tick(at(91));
  t.send(at(104, 7));
  for (let i = 91; i < 100; i++) {
    t.feed.tick(at(i, i));
  }
  expect(t.last().close).toBe(7);
  expect(t.state()).toEqual(stale);
  expect(t.errors).toHaveLength(1);

  vi.setSystemTime(START + 104 * M);
  for (let i = 100; i <= 104; i++) {
    t.feed.tick(at(i, i));
  }
  await tick(1);
  t.feed.tick(at(104, 131));
  expect(t.state()).toEqual(live);
  expect(t.loader.bars).toEqual(t.truth());
});

// Midnight in Warsaw is 22:00 UTC of the day before. On a Monday that is a small bar of the last week.
test.each([0, 3])('days that are stamped at exchange midnight, %i days after Monday', async (day) => {
  const t = await weeks(day);
  for (let i = 0; i < 20; i++) {
    t.send(bar(START + day * DAY - 2 * 60 * M, 110 + i));
    await tick(0.1);
  }
  expect(t.state()).toEqual(stale);
  expect(t.errors.map((error) => error.code)).toEqual(['invalid-data']);
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('"X" sent'));
  const requests = t.request.mock.calls.length;
  await tick(60);
  expect(t.request).toHaveBeenCalledTimes(requests);
});

test('one or two corrections in a row are used and leave the chart live', async () => {
  const t = await quarters(100);
  t.feed.tick(at(100));
  for (let i = 101; i < 104; i++) {
    t.feed.tick(at(i - 5, 200 + i));
    t.feed.tick(at(i - 4, 300 + i));
    expect(t.last()).toEqual(t.truth().at(-1));
    t.feed.tick(at(i));
    expect(t.last()).toEqual(t.truth().at(-1));
  }
  expect(t.state()).toEqual(live);
  expect(t.errors).toEqual([]);
  expect(t.request).toHaveBeenCalledTimes(1);
});

test('small bars that keep changing between good and bad ask for history like a retry', async () => {
  const t = await quarters(100);
  t.feed.tick(at(100));
  const requests: number[] = [];
  const start = Date.now();
  t.request.mockImplementation((...args) => {
    // Not the second one of a page that ends early.
    if (args[2].firstDataRequest) {
      requests.push((Date.now() - start) / 1000);
    }
    SimulatedForeignDatafeed.prototype.getBars.apply(t.feed, args);
  });
  for (let i = 0; i < 1200; i++) {
    for (let j = 0; j < 3; j++) {
      t.send({ ...at(100), close: 'x' });
    }
    t.feed.tick(at(100, i));
    await tick(0.1);
  }
  const gaps = requests.map((time, i) => time - (requests[i - 1] ?? 0));
  expect(gaps.length).toBeGreaterThan(5);
  gaps.forEach((gap, i) => expect(gap).toBeGreaterThanOrEqual(Math.min(2 ** i, 30) - 0.001));
});

test.each([100, 104, 119])(
  'a datafeed that sends its last 5 small bars with every update stays live: %i',
  async (minute) => {
    const t = await quarters(minute);
    t.feed.tick(at(minute));
    await tick(1);
    const requests = t.request.mock.calls.length;
    for (let i = 0; i < 40; i++) {
      vi.setSystemTime(START + (minute + i) * M);
      t.feed.tick(at(minute + i, 100 + i));
      for (let again = 0; again < 3; again++) {
        t.feed.past.slice(-5).forEach(t.send);
      }
      expect(t.state()).toEqual(live);
    }
    expect(t.errors).toEqual([]);
    expect(t.request).toHaveBeenCalledTimes(requests);
    expect(t.loader.bars).toEqual(t.truth());
  },
);

test('small bars that turn bad while a page loads: the chart does not get live with it, and hears of them once', async () => {
  const t = await quarters(100);
  t.feed.tick(at(100));
  await tick(200);
  const replies: Reply[] = [];
  t.feed.reply = (reply) => replies.push(reply);
  t.feed.tick(at(103, 101)); // after a pause, so the chart asks for a page
  for (let i = 0; i < 4; i++) {
    t.send({ ...at(103), close: 'x' });
  }
  t.feed.reply = ({ answer }) => answer();
  const requests = t.request.mock.calls.length;
  replies[0]!.answer();
  await tick(60);
  expect(t.state()).toEqual(stale);
  const report = 'live bars in a row were rejected';
  expect(t.errors.filter(({ message }) => message.includes(report))).toHaveLength(1);
  expect(t.request.mock.calls.length).toBeLessThanOrEqual(requests + 1); // the rest of that page
  t.feed.tick(at(103, 102));
  await tick(1);
  expect([t.state(), t.last()]).toEqual([live, t.truth().at(-1)]);
});

test('the same price as before after rejected small bars makes the chart live again', async () => {
  const t = await quarters(100);
  t.feed.tick(at(100));
  for (let i = 0; i < 3; i++) {
    t.send({ ...at(100), close: 'x' });
  }
  expect(t.state()).toEqual(stale);
  t.feed.tick(at(100));
  await tick(1);
  expect(t.state()).toEqual(live);
});
