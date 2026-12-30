import { vi } from 'vitest';
import { Loader, type LoaderState } from '../../src/data/loader.ts';
import { fromTradingViewDatafeed, type ForeignDatafeed, type ForeignPeriod } from '../../src/tradingview.ts';
import type { Bar, ChartError, Interval, SymbolInfo } from '../../src/types.ts';
import { bar } from './bars.ts';
import { flush } from './loader-setup.ts';
import { SimulatedForeignDatafeed } from './simulated-foreign-datafeed.ts';

export const M = 60_000;
export const DAY = 1440 * M;
export const START = Date.UTC(2026, 5, 1); // a Monday
export const at = (minute: number, close = 100): Bar => ({ ...bar(START + minute * M, close), volume: 1 });
const upTo = (minute: number) => Array.from({ length: minute + 1 }, (_, i) => at(i));

export const symbol = {
  name: 'X',
  minmov: 1,
  pricescale: 100,
  timezone: 'Etc/UTC',
  session: '24x7',
  supported_resolutions: ['1', '15', '1D', '1W'],
  has_intraday: true,
  intraday_multipliers: ['1'],
};

/** A minute bar for every minute since START. `slow` is how far the clock of the device is behind the market. */
export function market(minutes: number, slow = 0) {
  vi.setSystemTime(START + minutes * M - slow);
  return new SimulatedForeignDatafeed(upTo(minutes), symbol);
}

/** A server that takes a start, an end and a limit, and answers from the start on. It rounds the start down to `unit`. */
export function answerOldestFirst(feed: SimulatedForeignDatafeed, cap: number, unit = 1000) {
  const periods: ForeignPeriod[] = [];
  feed.getBars = (_symbol, _resolution, period, onResult) => {
    periods.push(period);
    const from = Math.floor((period.from * 1000) / unit) * unit;
    const bars = feed.past.filter(({ time }) => time >= from && time < period.to * 1000).slice(0, cap);
    onResult(bars, { noData: !bars.length });
  };
  return periods;
}

/** The real loader on top of the real adapter. With `info` charts share one symbol object. */
export async function openChart(
  feed: ForeignDatafeed,
  interval: Interval,
  datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true }),
  info?: SymbolInfo,
) {
  const states: LoaderState[] = [];
  const errors: ChartError[] = [];
  const loader = new Loader(datafeed, {
    onBars: () => {},
    onState: (state) => states.push(state),
    onError: (error) => errors.push(error),
  });
  loader.load('X', interval, info);
  await flush();
  const minutes = () => loader.bars.map(({ time }) => (time - START) / M);
  return { loader, errors, state: () => states.at(-1), minutes };
}

/** Neighbours in a market without pauses that are not one step apart. */
export const holes = (times: readonly number[], step = 1) =>
  times.flatMap((time, i) => (i && time - times[i - 1]! !== step ? [`${times[i - 1]} -> ${time}`] : []));
