import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { builtIntervals } from '../../../src/built-intervals.ts';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import type { Bar, Datafeed, Interval, SymbolInfo, TradingHours } from '../../../src/types.ts';
import { tick } from '../../helpers/loader-setup.ts';
import {
  firstDifference,
  MARKETS,
  marketHistory,
  naiveBars,
  newYorkMinutes,
  randomSource,
  type Market,
  type Minute,
} from '../../helpers/markets.ts';
import { SimulatedDatafeed } from '../../helpers/simulated-datafeed.ts';

// Against bars that a walk over every minute of the clock in New York has put together, without sessions and time zones of ours.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const weekdays = (sessions: readonly string[]) => ({
  mon: sessions,
  tue: sessions,
  wed: sessions,
  thu: sessions,
  fri: sessions,
});

/** The markets of the helper, in the words of a broker. */
const HOURS: Record<string, TradingHours> = {
  stock: { week: weekdays(['09:30-16:00']), exceptions: { '2026-11-27': ['09:30-13:00'] } },
  'stock with a lunch break': { week: weekdays(['09:30-11:30', '13:00-16:00']) },
  'overnight futures': { week: weekdays(['17:00-16:00']) },
  'overnight futures on every day': {
    week: { ...weekdays(['17:00-16:00']), sat: ['17:00-16:00'], sun: ['17:00-16:00'] },
  },
  '24x7': '24/7',
};
const STEPS: Partial<Record<Interval, number>> = { '5m': 5, '15m': 15, '1h': 60, '4h': 240 };
const INTERVALS: Interval[] = ['5m', '15m', '1h', '4h', '1D'];
const FROM = { '5m': '1m', '15m': '1m', '1h': '1m', '4h': '1m', '1D': '1m' } as const;

/** The minutes of each trading day. What trades from 17:00 on is of the next one. */
function naiveDays({ name }: Market, minutes: readonly Minute[], source: readonly Bar[]): Bar[] {
  const dayOf = new Map(
    minutes.map(({ time, date, minute }) => {
      const [month, day, year] = date.split('/').map(Number) as [number, number, number];
      return [time, Date.UTC(year, month - 1, day) + (name.startsWith('overnight') && minute >= 1020 ? DAY : 0)];
    }),
  );
  const days: Bar[] = [];
  for (const { time, open, high, low, close, volume } of source) {
    const day = dayOf.get(time)!;
    const last = days.at(-1);
    if (last?.time !== day) {
      days.push({ time: day, open, high, low, close, volume });
    } else {
      Object.assign(last, {
        high: Math.max(last.high, high),
        low: Math.min(last.low, low),
        close,
        volume: last.volume! + volume!,
      });
    }
  }
  return days;
}
const naive = (market: Market, minutes: readonly Minute[], source: readonly Bar[], interval: Interval) =>
  interval === '1D' ? naiveDays(market, minutes, source) : naiveBars(market, minutes, source, STEPS[interval]!);

const infoOf = ({ name }: Market): SymbolInfo => ({
  id: 'X',
  name: 'X',
  tickSize: 0.01,
  timezone: 'America/New_York',
  intervals: ['1m'],
  hours: HOURS[name],
});

function openChart(datafeed: Datafeed, interval: Interval) {
  let state: LoaderState | null = null;
  const loader = new Loader(datafeed, { onBars: () => {}, onState: (next) => (state = next), onError: () => {} });
  loader.load('X', interval);
  return { interval, loader, live: () => state?.kind === 'ready' && state.live };
}

// Both changes of the clock.
const year = [
  ...newYorkMinutes('2026-02-25T05:00Z', '2026-03-22T04:00Z'),
  ...newYorkMinutes('2026-10-19T04:00Z', '2026-12-01T05:00Z'),
];

test.each(MARKETS)('$name: page by page, whatever the server caps', async (market) => {
  const history = marketHistory(market, year, 7);
  for (const [i, interval] of INTERVALS.entries()) {
    const feed = new SimulatedDatafeed(history, infoOf(market));
    feed.cap = [Infinity, 1000, 777, 300, 1000][i]!;
    const { loader } = openChart(builtIntervals(feed, FROM), interval);
    await tick(0);
    for (let count = -1; loader.bars.length > count; await tick(0)) {
      count = loader.bars.length;
      loader.needOlder();
    }
    expect(loader.complete).toBe(true);
    expect(firstDifference(loader.bars, naive(market, year, history, interval)), interval).toBeNull();
    loader.destroy();
  }
});

// The clock goes back in the night to Sunday, November 1.
const week = newYorkMinutes('2026-10-26T04:00Z', '2026-11-03T05:00Z');
const LIVE_BARS = 250;

/** The states of a bar while it is open. */
const states = (bar: Bar): Bar[] => [
  { ...bar, high: bar.open, low: bar.open, close: bar.open, volume: 1 },
  { ...bar, low: bar.open, close: bar.high, volume: 2 },
  bar,
];

async function run(market: Market, seed: number) {
  const random = randomSource((seed * 1_000_003) % 2147483647);
  const chance = (probability: number) => random() < probability;
  const all = marketHistory(market, week, seed);
  const live = all.slice(-LIVE_BARS);
  vi.setSystemTime(live[0]!.time);
  const feed = new SimulatedDatafeed(all.slice(0, -LIVE_BARS), infoOf(market), ({ answer, fail }) => {
    const early = chance(0.5);
    const done = () => (chance(0.15) ? fail() : answer(early));
    if (chance(0.3)) {
      done();
    } else {
      setTimeout(done, random() * 20_000);
    }
  });
  if (chance(0.7)) {
    feed.cap = 400;
  }
  const datafeed = builtIntervals(feed, FROM);
  const charts = [0, 1].map(() => openChart(datafeed, INTERVALS[Math.floor(random() * INTERVALS.length)]!));
  const difference = ({ loader, interval }: (typeof charts)[number]) => {
    const expected = naive(market, week, feed.past, interval);
    return firstDifference(loader.bars, expected.slice(expected.length - loader.bars.length));
  };
  /** Changes a minute that is over, or adds one without a trade. Many of them are in a bar that is closed. */
  const correct = (last: Bar) => {
    const heard = Math.max(...[...feed.listeners].map(({ heardFrom }) => heardFrom));
    const about = feed.past.filter(({ time }) => time >= heard && time < last.time && time > last.time - 40 * MINUTE);
    const old = about[Math.floor(random() * about.length)];
    if (!old) {
      return false;
    }
    const price = 50 + random() * 100;
    feed.tick({ time: old.time, open: price, high: price + 1, low: price - 1, close: price, volume: 7 });
    return true;
  };
  const seen = { checks: 0, corrections: 0 };
  for (const bar of live) {
    if (bar.time > Date.now()) {
      await vi.advanceTimersByTimeAsync(bar.time - Date.now());
    }
    for (const state of states(bar)) {
      feed.tick(state);
      if (chance(0.05) && feed.listeners.size === charts.length && correct(state)) {
        seen.corrections++;
      }
      for (const listener of [...feed.listeners]) {
        if (listener.losing) {
          feed.recover(listener);
        } else if (chance(0.01)) {
          feed.lose(listener, Math.ceil(random() * (chance(0.2) ? 200 : 20)));
        }
      }
      for (const { loader, interval } of charts) {
        if (chance(0.002)) {
          loader.load('X', interval);
        }
        if (chance(0.01)) {
          loader.needOlder();
        }
        if (chance(0.01)) {
          loader.retry();
        }
      }
      await tick(random() * 25);
      if (!chance(0.1) || [...feed.listeners].some(({ losing, heardFrom }) => losing || heardFrom === Infinity)) {
        continue;
      }
      for (const chart of charts) {
        if (!chart.live()) {
          continue;
        }
        seen.checks++;
        expect(difference(chart), `seed ${seed}, ${chart.interval}`).toBeNull();
      }
    }
  }
  for (const { loader } of charts) {
    loader.destroy();
  }
  expect(feed.listeners.size).toBe(0);
  return seen;
}

test.each(MARKETS)('$name: live, with minutes that are missing, late, corrected or lost', async (market) => {
  let [checks, corrections] = [0, 0];
  for (let seed = 1; seed <= 2; seed++) {
    const seen = await run(market, seed);
    checks += seen.checks;
    corrections += seen.corrections;
  }
  expect(checks).toBeGreaterThan(50);
  expect(corrections).toBeGreaterThan(20);
});
