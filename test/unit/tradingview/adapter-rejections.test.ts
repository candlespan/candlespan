import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { ChartError } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';
import { flush, stale } from '../../helpers/loader-setup.ts';

// Datafeeds often declare their methods async: a failure then is a rejected promise, not a throw.

const signal = new AbortController().signal;
const fail = async () => {
  throw new Error('fetch failed');
};
const handlers = () => ({ onBar: vi.fn(), onDisconnect: vi.fn(), onReconnect: vi.fn() });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 5, 1) });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('a rejected onReady rejects and is called again', async () => {
  const feed = new FakeForeignDatafeed();
  const onReady = feed.onReady;
  feed.onReady = fail;
  const datafeed = fromTradingViewDatafeed(feed);
  await expect(datafeed.resolveSymbol('A', signal)).rejects.toThrow('fetch failed');
  feed.onReady = onReady;
  await expect(datafeed.resolveSymbol('A', signal)).resolves.toMatchObject({ id: 'AAPL' });
});

test('a rejected resolveSymbol rejects', async () => {
  const feed = new FakeForeignDatafeed();
  feed.resolveSymbol = fail;
  await expect(fromTradingViewDatafeed(feed).resolveSymbol('A', signal)).rejects.toThrow('fetch failed');
});

async function setup() {
  const feed = new FakeForeignDatafeed();
  const datafeed = fromTradingViewDatafeed(feed);
  const symbol = await datafeed.resolveSymbol('AAPL', signal);
  return { feed, datafeed, request: { symbol, interval: '1m' as const, limit: 1000 } };
}

test('a rejected getBars rejects', async () => {
  const t = await setup();
  t.feed.getBars = fail;
  await expect(t.datafeed.getBars(t.request, signal)).rejects.toThrow('fetch failed');
});

test('a rejected subscribeBars disconnects and forwards nothing afterwards', async () => {
  const t = await setup();
  const h = handlers();
  let late!: () => void;
  t.feed.subscribeBars = async (_symbol, _resolution, onTick, _id, onReset) => {
    late = () => {
      onTick(bar(1));
      onReset();
    };
    throw new Error('no socket');
  };
  t.datafeed.subscribeBars(t.request, h);
  await flush();
  late();
  expect(h.onDisconnect).toHaveBeenCalledTimes(1);
  expect(h.onReconnect).not.toHaveBeenCalled();
  expect(h.onBar).not.toHaveBeenCalled();
  expect(console.warn).toHaveBeenCalled();
});

test('a subscribeBars rejected after unsubscribe says nothing', async () => {
  const t = await setup();
  const h = handlers();
  t.feed.subscribeBars = fail;
  t.datafeed.subscribeBars(t.request, h)();
  await flush();
  expect(h.onDisconnect).not.toHaveBeenCalled();
});

test('a rejected subscribeBars is unsubscribed once, because it may have kept its listener', async () => {
  const t = await setup();
  let id = '';
  t.feed.subscribeBars = async (_symbol, _resolution, _onTick, listenerId) => {
    id = listenerId;
    throw new Error('no socket');
  };
  const unsubscribe = t.datafeed.subscribeBars(t.request, handlers());
  await flush();
  expect(t.feed.unsubscribed).toEqual([]);
  unsubscribe();
  unsubscribe();
  expect(t.feed.unsubscribed).toEqual([id]);
});

test('a subscribeBars rejected after unsubscribe is not unsubscribed again', async () => {
  const t = await setup();
  t.feed.subscribeBars = fail;
  const unsubscribe = t.datafeed.subscribeBars(t.request, handlers());
  unsubscribe();
  await flush();
  unsubscribe();
  expect(t.feed.unsubscribed).toHaveLength(1);
});

test('a rejected unsubscribeBars is only logged', async () => {
  const t = await setup();
  t.feed.unsubscribeBars = fail;
  t.datafeed.subscribeBars(t.request, handlers())();
  await flush();
  expect(console.warn).toHaveBeenCalled();
});

test('the chart is not shown as live after a rejected subscribeBars', async () => {
  const feed = new FakeForeignDatafeed();
  feed.answers = [[[bar(60_000)]]];
  feed.subscribeBars = fail;
  const states: LoaderState[] = [];
  const errors: ChartError[] = [];
  const loader = new Loader(fromTradingViewDatafeed(feed), {
    onBars: () => {},
    onState: (state) => states.push(state),
    onError: (error) => errors.push(error),
  });
  loader.load('AAPL', '1m');
  await flush();
  expect(loader.bars).toEqual([bar(60_000)]);
  expect(states.at(-1)).toEqual(stale);
  loader.destroy();
});
