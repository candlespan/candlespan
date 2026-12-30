import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { intervalMs } from '../../../src/interval.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { answerOldestFirst, DAY, holes, openChart, START, symbol } from '../../helpers/adapter-chart.ts';
import { bar } from '../../helpers/bars.ts';
import { live, tick } from '../../helpers/loader-setup.ts';
import { SimulatedForeignDatafeed } from '../../helpers/simulated-foreign-datafeed.ts';

// A clock of the device that is further behind the market than the first window reaches ahead of it.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const NEWEST = 20_000;

/** Something trades in every bar. The clock is `slow` bars behind the newest one. */
function steady(interval: Interval, slow: number) {
  const step = intervalMs(interval);
  const nth = (i: number): Bar => bar(START + i * step, 100 + (i % 7));
  vi.setSystemTime(START + (NEWEST - slow) * step);
  const feed = new SimulatedForeignDatafeed(
    Array.from({ length: NEWEST + 1 }, (_, i) => nth(i)),
    {
      ...symbol,
      supported_resolutions: ['1S', '5S', '1', '60', '1D'],
      has_seconds: true,
      seconds_multipliers: ['1', '5'],
      intraday_multipliers: ['1', '60'],
    },
  );
  const requests = vi.spyOn(feed, 'getBars');
  const open = async () => {
    const { loader, errors, state } = await openChart(feed, interval);
    const count = () => loader.bars.map(({ time }) => (time - START) / step);
    /** Five live bars, one per step. */
    const goOn = async (from: number) => {
      for (let i = from; i < from + 5; i++) {
        feed.tick(nth(i));
        await tick(step / 1000);
      }
    };
    return { errors, state, count, goOn };
  };
  return { feed, nth, requests, open };
}

test.each<[Interval, number]>([
  ['1s', 20 * 60],
  ['1s', 60 * 60],
  ['5s', 24 * 60],
  ['1m', 24 * 60],
  ['1h', 3 * 24],
  ['1D', 3],
  ['1D', 30],
])('%s: the first picture ends at the newest bar on a clock that is %i bars behind', async (interval, slow) => {
  const { count, errors, goOn, state } = await steady(interval, slow).open();
  expect([count().at(-1), state(), errors]).toEqual([NEWEST, live, []]);
  await goOn(NEWEST);
  expect([count().at(-1), holes(count()), state(), errors]).toEqual([NEWEST + 4, [], live, []]);
});

// The first window of a repair reaches only 100 bars ahead.
test.each<[Interval, number]>([
  ['1s', 3 * 60],
  ['1s', 60 * 60],
  ['5s', 2 * 60],
  ['1m', 3 * 60],
])('%s: bars that were missed leave no hole on a clock that is %i bars behind', async (interval, slow) => {
  const { feed, nth, open } = steady(interval, slow);
  const { count, errors, goOn, state } = await open();
  await goOn(NEWEST);
  vi.setSystemTime(Date.now() + 400 * intervalMs(interval));
  feed.outage(Array.from({ length: 400 }, (_, i) => nth(NEWEST + 5 + i)));
  await tick(1);
  await goOn(NEWEST + 405);
  expect([count().at(-1), holes(count()), state(), errors]).toEqual([NEWEST + 409, [], live, []]);
});

test('a server that answers with the newest 500 bars of a window leaves no hole between two of them', async () => {
  const { feed, open } = steady('1s', 60 * 60);
  feed.cap = 500;
  const { count, errors } = await open();
  expect([count().at(-1), holes(count()), errors]).toEqual([NEWEST, [], []]);
});

// Such an answer to a window of just as many bars ends at the time of the slow clock.
test.each<[Interval, number, number]>([
  ['1s', 60 * 60, 1000],
  ['5s', 24 * 60, 500],
  ['1m', 5 * 60, 1000],
  ['1D', 3, 500],
])(
  '%s: on a clock that is %i bars behind, a server that answers with the oldest %i bars of a window',
  async (interval, slow, cap) => {
    const { feed, open } = steady(interval, slow);
    vi.setSystemTime(Date.now() + intervalMs(interval) / 2);
    answerOldestFirst(feed, cap);
    const { count, errors, state } = await open();
    expect([count().at(-1), holes(count()), state(), errors]).toEqual([NEWEST, [], live, []]);
  },
);

test.each([5, 5 * 60])(
  'a repair on a clock that is %i minutes behind, from a server that answers with the oldest 100 bars',
  async (slow) => {
    const { feed, nth, open } = steady('1m', slow);
    answerOldestFirst(feed, 100);
    const { count, errors, goOn, state } = await open();
    await goOn(NEWEST);
    vi.setSystemTime(Date.now() + 400 * intervalMs('1m'));
    feed.outage(Array.from({ length: 400 }, (_, i) => nth(NEWEST + 5 + i)));
    await tick(1);
    await goOn(NEWEST + 405);
    expect([count().at(-1), holes(count()), state(), errors]).toEqual([NEWEST + 409, [], live, []]);
  },
);

test('1m: a closed night does not hide the newest bars on a clock that is a day behind', async () => {
  const { feed, open } = steady('1m', 24 * 60);
  // 6.5 hours a day, and the newest bar is 90 minutes after the open.
  const traded = feed.past.filter((_, i) => (i + 1440 - ((NEWEST - 90) % 1440)) % 1440 < 390);
  feed.past.splice(0, Infinity, ...traded);
  const { count, errors, goOn, state } = await open();
  await goOn(NEWEST);
  const night = `${NEWEST - 90 - 1051} -> ${NEWEST - 90}`;
  expect([count().at(-1), holes(count()), state(), errors]).toEqual([NEWEST + 4, [night], live, []]);
});

test('a trading day that opens on the evening before in UTC is no sign of a slow clock', async () => {
  const { open, requests } = steady('1D', 1);
  vi.setSystemTime(Date.now() + 0.9 * DAY);
  const { count, errors, state } = await open();
  expect([count().at(-1), state(), errors, requests.mock.calls.length]).toEqual([NEWEST, live, [], 1]);
});
