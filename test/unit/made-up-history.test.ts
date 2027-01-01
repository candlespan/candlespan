import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { acme, historyFeed, oilOfApril2020, tenYears } from '../../examples/made-up-history.ts';
import { checkBars } from '../../src/data/bars.ts';
import { Loader, type LoaderState } from '../../src/data/loader.ts';
import type { Bar, ChartError } from '../../src/types.ts';
import { flush } from '../helpers/loader-setup.ts';

const DAY = 86_400_000;
const day = ({ time }: Bar) => new Date(time).toISOString().replace('T00:00:00.000Z', '');
const weekday = ({ time }: Bar) => new Date(time).getUTCDay();
const cents = (price: number) => Number(price.toFixed(2));
const prices = ({ open, high, low, close }: Bar) => [open, high, low, close];

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('ten years: 522 Mondays, 370 at first and 100,000 at last', () => {
  const bars = tenYears();
  expect(bars).toHaveLength(522);
  expect([day(bars[0]!), ...new Set(bars.map(weekday))]).toEqual(['2016-01-04', 1]);
  expect(new Set(bars.slice(1).map(({ time }, i) => time - bars[i]!.time))).toEqual(new Set([7 * DAY]));
  expect([bars[0]!.close, bars.at(-1)!.close]).toEqual([370, 100_000]);
  expect(bars[11]!.close).toBe(590.9); // the top of the first of twelve waves
  for (const [i, { open, high, low, close }] of bars.entries()) {
    if (i > 0) {
      expect(open).toBe(bars[i - 1]!.close);
    }
    expect([high, low]).toEqual([cents(Math.max(open, close) * 1.02), cents(Math.min(open, close) * 0.98)]);
  }
});

test('oil: 65 weekdays, three days as they were, and no other low at or below 0', () => {
  const bars = oilOfApril2020();
  expect(bars).toHaveLength(65);
  expect([day(bars[0]!), day(bars.at(-1)!)]).toEqual(['2020-03-02', '2020-05-29']);
  expect(bars.every((bar) => weekday(bar) >= 1 && weekday(bar) <= 5)).toBe(true);
  const on = (date: string) => bars.find((bar) => day(bar) === date)!;
  expect(on('2020-04-17').close).toBe(18.27);
  expect(prices(on('2020-04-20'))).toEqual([17.73, 17.85, -40.32, -37.63]);
  expect(prices(on('2020-04-21'))).toEqual([-14, 13.86, -16.74, 10.01]);
  expect(bars.filter(({ low }) => low <= 0).map(day)).toEqual(['2020-04-20', '2020-04-21']);
});

test('acme: the same list twice, 120 weekdays, 44 to 56, the last close is 50', () => {
  const bars = acme();
  expect(acme()).toEqual(bars);
  expect(bars).toHaveLength(120);
  expect(new Set(bars.map(weekday))).toEqual(new Set([1, 2, 3, 4, 5]));
  expect([day(bars[0]!), day(bars.at(-1)!), bars.at(-1)!.close]).toEqual(['2025-09-29', '2026-03-13', 50]);
  const [lowest, highest] = [Math.min(...bars.map(({ low }) => low)), Math.max(...bars.map(({ high }) => high))];
  expect([Math.floor(lowest), Math.ceil(highest)]).toEqual([44, 56]);
  // For the volume module.
  expect(bars.every(({ volume }) => volume! > 0)).toBe(true);
});

test('every bar is one that a chart takes', () => {
  for (const bars of [tenYears(), oilOfApril2020(), acme()]) {
    expect(checkBars(bars)).toBeNull();
    expect(
      bars.filter(({ open, high, low, close }) => low > Math.min(open, close) || high < Math.max(open, close)),
    ).toEqual([]);
    expect(bars.flatMap(prices).filter((price) => cents(price) !== price)).toEqual([]);
  }
});

test('the feed gives a list whole, and nothing older', async () => {
  const bars = acme();
  const errors: ChartError[] = [];
  const states: LoaderState[] = [];
  const feed = historyFeed({ ACME: { bars, interval: '1D', tickSize: 0.01 } });
  const loader = new Loader(feed, {
    onBars() {},
    onState: (state) => states.push(state),
    onError: (error) => errors.push(error),
  });
  const load = async (symbol: string) => {
    loader.load(symbol, '1D');
    await flush();
    return states.at(-1)!;
  };
  expect((await load('ACME')).kind).toBe('ready');
  expect(loader.symbol).toMatchObject({ name: 'ACME', tickSize: 0.01, intervals: ['1D'] });
  expect(loader.bars).toEqual(bars);
  loader.needOlder();
  await flush();
  expect([loader.complete, loader.bars.length, errors]).toEqual([true, 120, []]);
  for (const symbol of ['NOPE', 'constructor']) {
    expect(await load(symbol)).toEqual({ kind: 'failed', message: `There are no made-up prices of ${symbol}` });
  }
  expect(errors.map(({ code }) => code)).toEqual(['datafeed', 'datafeed']);
  loader.destroy();
});
