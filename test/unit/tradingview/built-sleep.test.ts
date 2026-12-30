// The page of a chart that wakes from sleep, beside the live bars of an interval that it builds itself.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { builtIntervals } from '../../../src/built-intervals.ts';
import { Loader } from '../../../src/data/loader.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { deferred, flush, tick } from '../../helpers/loader-setup.ts';

const START = Date.UTC(2026, 5, 1);
beforeEach(() => void vi.useFakeTimers({ now: START }));
afterEach(() => void vi.useRealTimers());

const S = 1000;
const second = (n: number, close = 100): Bar => ({ ...bar(START + n * S, close), volume: 1 });

/** A chart whose device slept after the bar of second 0, and its history when it wakes. */
async function slept(interval: Interval, seconds: number, ...history: Bar[]) {
  vi.setSystemTime(START);
  const feed = new FakeDatafeed();
  feed.info = { ...feed.info, intervals: ['1s'], hours: '24/7' };
  feed.pages = [[second(0)]];
  let wake = (_woke: boolean) => {};
  const loader = new Loader(
    builtIntervals(feed, { [interval]: '1s' } as Partial<Record<Interval, Interval>>),
    { onBars: () => {}, onState: () => {}, onError: () => {} },
    { watch: (listener) => ((wake = listener), () => {}), ran: () => {} },
  );
  loader.load('X', interval);
  await flush();
  feed.emit(second(0));
  await tick(seconds);
  const page = deferred();
  feed.pages = [page.promise];
  wake(true);
  const arrive = () => (page.resolve([second(0), ...history]), flush());
  return { loader, feed, arrive, last: () => loader.bars.at(-1) };
}

test('a live bar while the page of a wake is on its way: the bar has what was missed at once, not with the next trade', async () => {
  const t = await slept('10s', 5, second(1, 150), second(2), second(3), second(4), second(5, 105));
  t.feed.emit(second(5, 105));
  await t.arrive();
  expect(t.last()).toMatchObject({ high: 150, close: 105, volume: 6 });
  t.feed.emit(second(6, 106));
  expect(t.last()).toMatchObject({ high: 150, close: 106, volume: 7 });
  t.loader.destroy();
});

test('the page of a wake has the start of the next bar: the first live bar goes on from there', async () => {
  const t = await slept('5s', 5, second(1), second(2), second(3), second(4), second(5, 150));
  await t.arrive();
  t.feed.emit(second(6, 105));
  expect(t.last()).toMatchObject({ time: START + 5 * S, open: 150, high: 150, low: 105, close: 105, volume: 2 });
  t.loader.destroy();
});
