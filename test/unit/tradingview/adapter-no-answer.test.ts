import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import { at, holes, market, openChart } from '../../helpers/adapter-chart.ts';
import { flush, live, tick } from '../../helpers/loader-setup.ts';

// A TradingView-style datafeed that forgets to call back.

const message = 'no answer within 60 seconds';
const signal = new AbortController().signal;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test.each(['1m', '15m'] as const)('%s: a page that never comes is reported and asked for again', async (interval) => {
  const feed = market(3000);
  vi.spyOn(feed, 'getBars').mockImplementationOnce(() => {});
  const { errors, state } = await openChart(feed, interval);
  await tick(60);
  expect(errors.map(({ code, message }) => [code, message])).toEqual([['datafeed', message]]);
  await tick(1);
  expect(state()).toEqual(live);
  await tick(1);
  expect(vi.getTimerCount()).toBe(0);
});

test('a page of many slow requests has the time for all of them', async () => {
  const feed = market(3007);
  feed.cap = 5; // so few bars that the first answer has no whole 15m bar
  let requests = 0;
  feed.reply = ({ answer }) => (requests++, setTimeout(answer, 40_000));
  const { errors, minutes, state } = await openChart(feed, '15m');
  await tick(80);
  feed.tick(at(3007));
  await tick(220);
  expect([requests, errors]).toEqual([2, []]);
  expect(state()).toEqual(live);
  expect(holes(minutes(), 15)).toEqual([]);
});

test.each(['onReady', 'resolveSymbol'] as const)(
  '%s that never calls back is reported, and the next try asks again',
  async (method) => {
    const feed = market(3000);
    const call = vi.spyOn(feed, method).mockImplementationOnce(() => {});
    const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
    const lost = expect(datafeed.resolveSymbol('X', signal)).rejects.toThrow(message);
    await tick(60);
    await lost;
    await expect(datafeed.resolveSymbol('X', signal)).resolves.toMatchObject({ id: 'X' });
    expect(call).toHaveBeenCalledTimes(2);
  },
);

test('a chart whose datafeed is slow twice, in onReady and in resolveSymbol', async () => {
  const feed = market(3000);
  const { onReady, resolveSymbol } = feed;
  feed.onReady = (...args) => void setTimeout(() => onReady.apply(feed, args), 40_000);
  feed.resolveSymbol = (...args) => void setTimeout(() => resolveSymbol.apply(feed, args), 40_000);
  const { errors, state } = await openChart(feed, '1m');
  await tick(80);
  expect([state(), errors]).toEqual([live, []]);
});

test('a removed chart leaves no timer behind, and a live bar still comes to the others', async () => {
  const feed = market(3000);
  const first = await openChart(feed, '1m');
  await tick(1);
  feed.reply = () => {};
  const second = await openChart(feed, '1m');
  second.loader.destroy();
  await flush();
  expect(vi.getTimerCount()).toBe(0);
  feed.tick(at(3000, 101));
  expect(first.loader.bars.at(-1)!.close).toBe(101);
});

test('a page that takes longer than 10 minutes asks for nothing more', async () => {
  const feed = market(3000);
  // From the start of a window on, so the adapter has to ask for the rest again and again.
  feed.getBars = (_symbol, _resolution, { from }, onResult) => {
    const bars = feed.past.filter(({ time }) => time >= from * 1000).slice(0, 10);
    feed.running++;
    setTimeout(() => (feed.running--, onResult(bars, { noData: false })), 55_000);
  };
  const { errors } = await openChart(feed, '1m');
  await tick(700);
  expect(errors.map(({ message }) => message)).toEqual(['no answer within 600 seconds']);
  expect(feed.running).toBe(1); // that of the next try
});
