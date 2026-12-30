import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { ChartError } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';
import { flush, live } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers({ now: 10_001 * M });
});
afterEach(() => {
  vi.useRealTimers();
});

const M = 60_000;
const at = (minute: number, close?: number) => bar(minute * M, close);

test('the loader runs on top of the adapter', async () => {
  const feed = new FakeForeignDatafeed();
  const states: LoaderState[] = [];
  const errors: ChartError[] = [];
  const loader = new Loader(fromTradingViewDatafeed(feed), {
    onBars: () => {},
    onState: (state) => states.push(state),
    onError: (error) => errors.push(error),
  });
  const times = () => loader.bars.map((b) => b.time / M);

  feed.answers = [[[at(10_000), at(10_001)]]];
  loader.load('AAPL', '1m');
  await flush();
  expect(times()).toEqual([10_000, 10_001]);
  expect(states.at(-1)).toEqual(live);

  // An older page across a gap: the feed points at the bars before it.
  feed.answers = [[[], { noData: true, nextTime: 500 * M }], [[at(499), at(500)]]];
  loader.needOlder();
  await flush();
  expect(times()).toEqual([499, 500, 10_000, 10_001]);

  const sub = feed.subscriptions[0]!;
  sub.onTick(at(10_001, 11));
  sub.onTick(at(10_002, 12));
  expect(times()).toEqual([499, 500, 10_000, 10_001, 10_002]);
  expect(loader.bars.at(-2)!.close).toBe(11);

  vi.setSystemTime(10_004 * M);
  feed.answers = [[[at(10_002, 13), at(10_003), at(10_004)]]];
  sub.onReset();
  await flush();
  expect(times()).toEqual([499, 500, 10_000, 10_001, 10_002, 10_003, 10_004]);
  expect(loader.bars.at(-3)!.close).toBe(13);
  expect(feed.requests.at(-1)!.period).toMatchObject({ countBack: 100, firstDataRequest: true });
  expect(states.at(-1)).toEqual(live);

  feed.answers = [[[], { noData: true }]];
  loader.needOlder();
  await flush();
  const requests = feed.requests.length;
  loader.needOlder();
  await flush();
  expect(feed.requests).toHaveLength(requests);
  expect(errors).toEqual([]);

  loader.destroy();
  expect(feed.unsubscribed).toEqual([sub.id]);
});
