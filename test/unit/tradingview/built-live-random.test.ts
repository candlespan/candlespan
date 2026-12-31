import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import { buildBars } from '../../../src/building/build-bars.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import type { Bar, Datafeed, Interval } from '../../../src/types.ts';
import { tick } from '../../helpers/loader-setup.ts';
import {
  firstDifference,
  MARKETS,
  marketHistory,
  newYorkMinutes,
  randomSource,
  type Market,
} from '../../helpers/markets.ts';
import { SimulatedForeignDatafeed } from '../../helpers/simulated-foreign-datafeed.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const INTERVALS: Interval[] = ['5m', '15m', '1h', '2h', '4h'];

// The clock goes back in the night to Sunday, November 1. Stocks and futures end on Monday.
const minutes = newYorkMinutes('2026-10-26T04:00Z', '2026-11-03T05:00Z');
const LIVE_BARS = 250;
const CHECKED = 0.1; // of the ticks

function openChart(datafeed: Datafeed, interval: Interval) {
  let state: LoaderState | null = null;
  const loader = new Loader(datafeed, { onBars: () => {}, onState: (next) => (state = next), onError: () => {} });
  loader.load('X', interval);
  return { interval, loader, live: () => state?.kind === 'ready' && state.live };
}

/** The states of a bar while it is open. */
const states = (bar: Bar): Bar[] => [
  { ...bar, high: bar.open, low: bar.open, close: bar.open, volume: 1 },
  { ...bar, low: bar.open, close: bar.high, volume: 2 },
  bar,
];

async function run(market: Market, seed: number) {
  const random = randomSource((seed * 1_000_003) % 2147483647); // the first number of a small seed is always small
  const chance = (probability: number) => random() < probability;
  const all = marketHistory(market, minutes, seed);
  const live = all.slice(-LIVE_BARS);
  vi.setSystemTime(live[0]!.time);
  const feed = new SimulatedForeignDatafeed(
    all.slice(0, -LIVE_BARS),
    {
      name: 'X',
      minmov: 1,
      pricescale: 100,
      timezone: 'America/New_York',
      session: market.session,
      supported_resolutions: ['5', '15', '60', '120', '240'],
      has_intraday: true,
      intraday_multipliers: ['1'],
      ...(market.corrections && { corrections: market.corrections }),
    },
    ({ answer, fail }) => {
      const early = chance(0.5);
      const done = () => (chance(0.15) ? fail() : answer(early));
      if (chance(0.3)) {
        done();
      } else {
        setTimeout(done, random() * (chance(0.05) ? 1_500_000 : 90_000));
      }
    },
  );
  if (chance(0.7)) {
    feed.cap = 60; // a long outage then takes several pages
  }
  const adapter = fromTradingViewDatafeed(feed, { builtIntervals: true });
  // Half of the time both charts get one symbol object.
  let shared: ReturnType<Datafeed['resolveSymbol']> | undefined;
  const caching: Datafeed = {
    ...adapter,
    resolveSymbol: (name, signal) => (shared ??= adapter.resolveSymbol(name, signal)),
  };
  const datafeed = chance(0.5) ? caching : adapter;
  const charts = [0, 1].map(() => openChart(datafeed, INTERVALS[Math.floor(random() * INTERVALS.length)]!));
  const calendar = parseSession(market.session, market.corrections, 'America/New_York');
  const difference = (chart: (typeof charts)[number], count: number) => {
    const built = buildBars(feed.past.slice(-count), chart.interval, calendar);
    // The oldest of the last few small bars may be in the middle of a bar.
    const expected = count === Infinity ? built : built.slice(1);
    return firstDifference(chart.loader.bars.slice(-expected.length), expected.slice(-chart.loader.bars.length));
  };
  /** Changes an earlier minute, or adds one without a trade, in the last five. They are in the open bar of every chart. */
  const correct = (last: Bar) => {
    const [open] = buildBars([last], '5m', calendar);
    const minute = Math.floor((random() * (last.time - open!.time)) / 60_000);
    const price = 50 + random() * 100;
    if (open!.time < last.time) {
      feed.tick({
        time: open!.time + minute * 60_000,
        open: price,
        high: price + 1,
        low: price - 1,
        close: price,
        volume: 7,
      });
    }
  };
  let checks = 0;

  for (const bar of live) {
    // Mostly ahead of the clock by less than a minute, so requests are answered between ticks.
    if (bar.time > Date.now()) {
      await vi.advanceTimersByTimeAsync(bar.time - Date.now());
    }
    for (const state of states(bar)) {
      feed.tick(state);
      // A chart cannot know of a correction between its first page and its subscription.
      if (chance(0.05) && feed.listeners.size === charts.length) {
        correct(state);
      }
      for (const listener of [...feed.listeners.values()]) {
        if (listener.losing) {
          listener.losing--;
          if (!listener.losing) {
            listener.onReset();
          }
        } else if (chance(0.01)) {
          listener.losing = Math.ceil(random() * (chance(0.2) ? 400 : 20));
        } else if (chance(0.005)) {
          listener.onReset();
        }
      }
      for (const chart of charts) {
        if (chance(0.002)) {
          chart.loader.load('X', chart.interval);
        }
        if (chance(0.01)) {
          chart.loader.needOlder();
        }
        if (chance(0.01)) {
          chart.loader.retry();
        }
      }
      await tick(random() * 25);
      if (!chance(CHECKED)) {
        continue; // comparing after every tick is slow
      }
      // Bars between the first page and the subscription are only noticed with the first tick.
      if ([...feed.listeners.values()].some((listener) => listener.losing || !listener.heard)) {
        continue;
      }
      for (const chart of charts) {
        if (!chart.live()) {
          continue;
        }
        checks++;
        expect(difference(chart, 600), `seed ${seed}, ${chart.interval}`).toBeNull();
      }
    }
  }

  feed.reply = ({ answer }) => answer();
  for (const listener of [...feed.listeners.values()]) {
    if (listener.losing) {
      listener.onReset();
    }
    listener.losing = 0;
  }
  await tick(3600);
  for (const chart of charts) {
    expect(chart.live(), `seed ${seed}`).toBe(true);
    expect(chart.loader.bars.length).toBeGreaterThan(0);
    expect(difference(chart, Infinity), `seed ${seed}, ${chart.interval}`).toBeNull();
    chart.loader.destroy();
  }
  expect(feed.listeners.size).toBe(0);
  return checks;
}

test.each(MARKETS)(
  '$name: live bars equal the bars built from history, whatever is lost, late or reloaded',
  async (market) => {
    let checks = 0;
    for (let seed = 1; seed <= 2; seed++) {
      checks += await run(market, seed);
    }
    expect(checks).toBeGreaterThan(50);
  },
);
